import 'dart:math';

import 'package:material_ui/material_ui.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../workspace/workspace_repository.dart';

class PurchasingScreen extends StatefulWidget {
  const PurchasingScreen({
    super.key,
    required this.membership,
    required this.branch,
    required this.permissions,
  });

  final BusinessMembership membership;
  final BusinessBranch branch;
  final Set<String> permissions;

  @override
  State<PurchasingScreen> createState() => _PurchasingScreenState();
}

class _PurchasingScreenState extends State<PurchasingScreen>
    with SingleTickerProviderStateMixin {
  final _db = Supabase.instance.client;
  late final TabController _tabs;
  bool _loading = true;
  bool _busy = false;
  String? _error;
  List<Map<String, dynamic>> _suppliers = [];
  List<Map<String, dynamic>> _warehouses = [];
  List<Map<String, dynamic>> _products = [];
  List<Map<String, dynamic>> _orders = [];
  List<Map<String, dynamic>> _items = [];
  List<Map<String, dynamic>> _receipts = [];

  String get _businessId => widget.membership.businessId;

  String _newIdempotencyKey() {
    final random = Random.secure();
    final bytes = List<int>.generate(16, (_) => random.nextInt(256));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    final hex = bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
    return '${hex.substring(0, 8)}-${hex.substring(8, 12)}-${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20)}';
  }
  bool can(String key) => widget.permissions.contains(key);
  bool get _canRead => can('purchasing.orders.read');
  bool get _canManage => can('purchasing.orders.manage');
  bool get _canReceive =>
      can('purchasing.receive') && can('inventory.stock.manage');

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: 2, vsync: this)..addListener(_onTabChanged);
    _load();
  }

  void _onTabChanged() {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    _tabs.removeListener(_onTabChanged);
    _tabs.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    if (!can('suppliers.read') && !_canRead && !_canManage) {
      setState(() {
        _loading = false;
        _error = 'مجوز مشاهده اطلاعات خرید برای این شعبه فعال نیست.';
      });
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final results = await Future.wait([
        can('suppliers.read')
            ? _db.from('suppliers').select('id,name,phone,email,status')
                .eq('business_id', _businessId).order('name').limit(500)
            : Future.value(<Map<String, dynamic>>[]),
        _canRead || _canManage || _canReceive
            ? _db.from('warehouses').select('id,branch_id,name,status,is_default')
                .eq('business_id', _businessId).eq('branch_id', widget.branch.id)
                .eq('status', 'active').order('is_default', ascending: false)
            : Future.value(<Map<String, dynamic>>[]),
        _canManage
            ? _db.from('products').select('id,name,sku,purchase_price,product_type')
                .eq('business_id', _businessId).eq('status', 'active')
                .eq('product_type', 'goods').order('name').limit(500)
            : Future.value(<Map<String, dynamic>>[]),
        _canRead
            ? _db.from('purchase_orders').select(
                'id,branch_id,warehouse_id,supplier_id,order_number,status,order_date,expected_at,subtotal,notes,created_at,received_at')
                .eq('business_id', _businessId).eq('branch_id', widget.branch.id)
                .order('created_at', ascending: false).limit(200)
            : Future.value(<Map<String, dynamic>>[]),
      ]);
      final orders = List<Map<String, dynamic>>.from(results[3]);
      final orderIds = orders.map((o) => o['id'] as String).toList();
      List<Map<String, dynamic>> items = [];
      List<Map<String, dynamic>> receipts = [];
      if (orderIds.isNotEmpty && _canRead) {
        final related = await Future.wait([
          _db.from('purchase_order_items')
              .select('id,purchase_order_id,product_id,product_name_snapshot,quantity,unit_cost,line_total,received_quantity')
              .eq('business_id', _businessId).inFilter('purchase_order_id', orderIds),
          _db.from('purchase_receipts')
              .select('id,purchase_order_id,received_at,note')
              .eq('business_id', _businessId).inFilter('purchase_order_id', orderIds)
              .order('received_at', ascending: false),
        ]);
        items = List<Map<String, dynamic>>.from(related[0]);
        receipts = List<Map<String, dynamic>>.from(related[1]);
      }
      if (!mounted) return;
      setState(() {
        _suppliers = List<Map<String, dynamic>>.from(results[0]);
        _warehouses = List<Map<String, dynamic>>.from(results[1]);
        _products = List<Map<String, dynamic>>.from(results[2]);
        _orders = orders;
        _items = items;
        _receipts = receipts;
        _loading = false;
      });
    } on PostgrestException catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = e.code == '42P01' || e.code == 'PGRST205'
            ? 'ساختار ماژول خرید هنوز روی این محیط نصب نشده است.'
            : 'دریافت اطلاعات خرید انجام نشد. مجوزها را بررسی کنید.';
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = 'ارتباط با اطلاعات خرید برقرار نشد.';
      });
    }
  }

  Future<void> _perform(Future<void> Function() action, String success) async {
    setState(() => _busy = true);
    try {
      await action();
      if (!mounted) return;
      _toast(success);
      await _load();
    } on PostgrestException catch (e) {
      if (mounted) {
        _toast(e.code == '42501'
            ? 'مجوز لازم برای این عملیات فعال نیست.'
            : 'عملیات انجام نشد؛ اطلاعات را بررسی کنید.');
      }
    } catch (_) {
      if (mounted) _toast('عملیات انجام نشد. دوباره تلاش کنید.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _toast(String message) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
  }

  Future<void> _createSupplier() async {
    final name = TextEditingController();
    final phone = TextEditingController();
    final email = TextEditingController();
    final nationalId = TextEditingController();
    final accepted = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('تأمین‌کننده جدید'),
        content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(controller: name, maxLength: 180, decoration: const InputDecoration(labelText: 'نام تأمین‌کننده *')),
          TextField(controller: phone, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'تلفن')),
          TextField(controller: email, keyboardType: TextInputType.emailAddress, decoration: const InputDecoration(labelText: 'ایمیل')),
          TextField(controller: nationalId, decoration: const InputDecoration(labelText: 'شناسه ملی')),
        ])),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('انصراف')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('ثبت')),
        ],
      ),
    );
    if (accepted == true) {
      if (name.text.trim().length < 2) {
        _toast('نام تأمین‌کننده باید حداقل دو نویسه باشد.');
      } else {
        await _perform(() async {
          await _db.from('suppliers').insert({
            'business_id': _businessId,
            'name': name.text.trim(),
            'phone': phone.text.trim().isEmpty ? null : phone.text.trim(),
            'email': email.text.trim().isEmpty ? null : email.text.trim(),
            'national_id': nationalId.text.trim().isEmpty ? null : nationalId.text.trim(),
            'created_by': _db.auth.currentUser!.id,
          });
        }, 'تأمین‌کننده ثبت شد.');
      }
    }
    name.dispose();
    phone.dispose();
    email.dispose();
    nationalId.dispose();
  }

  Future<void> _createOrder() async {
    if (_suppliers.where((s) => s['status'] == 'active').isEmpty ||
        _warehouses.isEmpty || _products.isEmpty) {
      _toast('برای سفارش، تأمین‌کننده فعال، انبار و کالای قابل خرید لازم است.');
      return;
    }
    String supplierId = _suppliers.firstWhere((s) => s['status'] == 'active')['id'] as String;
    String warehouseId = _warehouses.first['id'] as String;
    String productId = _products.first['id'] as String;
    final number = TextEditingController(text: 'PO-${DateTime.now().millisecondsSinceEpoch}');
    final quantity = TextEditingController(text: '1');
    final unitCost = TextEditingController(
      text: (_products.first['purchase_price'] as num).toString(),
    );
    final notes = TextEditingController();
    final accepted = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(builder: (ctx, setDialog) => AlertDialog(
        title: const Text('سفارش خرید جدید'),
        content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(controller: number, decoration: const InputDecoration(labelText: 'شماره سفارش *')),
          DropdownButtonFormField<String>(
            initialValue: supplierId,
            decoration: const InputDecoration(labelText: 'تأمین‌کننده'),
            items: _suppliers.where((s) => s['status'] == 'active').map((s) =>
              DropdownMenuItem(value: s['id'] as String, child: Text(s['name'] as String))).toList(),
            onChanged: (v) => setDialog(() => supplierId = v!),
          ),
          DropdownButtonFormField<String>(
            initialValue: warehouseId,
            decoration: const InputDecoration(labelText: 'انبار مقصد'),
            items: _warehouses.map((w) => DropdownMenuItem(
              value: w['id'] as String, child: Text(w['name'] as String))).toList(),
            onChanged: (v) => setDialog(() => warehouseId = v!),
          ),
          DropdownButtonFormField<String>(
            initialValue: productId,
            decoration: const InputDecoration(labelText: 'کالا'),
            items: _products.map((p) => DropdownMenuItem(
              value: p['id'] as String, child: Text(p['name'] as String))).toList(),
            onChanged: (v) => setDialog(() {
              productId = v!;
              unitCost.text = (_products.firstWhere((p) => p['id'] == v)['purchase_price'] as num).toString();
            }),
          ),
          TextField(controller: quantity, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'تعداد')),
          TextField(controller: unitCost, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'قیمت واحد (ریال)')),
          TextField(controller: notes, maxLength: 2000, decoration: const InputDecoration(labelText: 'یادداشت')),
        ])),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('انصراف')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('ایجاد پیش‌نویس')),
        ],
      )),
    );
    if (accepted == true) {
      final q = num.tryParse(quantity.text);
      final cost = num.tryParse(unitCost.text);
      if (number.text.trim().isEmpty || q == null || q <= 0 || cost == null || cost < 0) {
        _toast('شماره سفارش، تعداد و قیمت را بررسی کنید.');
      } else {
        await _perform(() async {
          await _db.rpc('create_purchase_order_draft', params: {
            'p_business_id': _businessId,
            'p_branch_id': widget.branch.id,
            'p_warehouse_id': warehouseId,
            'p_supplier_id': supplierId,
            'p_order_number': number.text.trim(),
            'p_items': [
              {'product_id': productId, 'quantity': q, 'unit_cost': cost}
            ],
            'p_order_date': DateTime.now().toIso8601String().substring(0, 10),
            'p_expected_at': null,
            'p_notes': notes.text.trim().isEmpty ? null : notes.text.trim(),
          });
        }, 'پیش‌نویس سفارش خرید ایجاد شد.');
      }
    }
    number.dispose();
    quantity.dispose();
    unitCost.dispose();
    notes.dispose();
  }

  Future<void> _submitOrder(Map<String, dynamic> order) async {
    await _perform(() async {
      await _db.rpc('submit_purchase_order', params: {
        'p_purchase_order_id': order['id'],
      });
    }, 'سفارش برای دریافت آماده شد.');
  }

  Future<void> _receiveOrder(Map<String, dynamic> order) async {
    final lines = _items.where((i) => i['purchase_order_id'] == order['id']).toList();
    if (lines.isEmpty) return;
    final controllers = <String, TextEditingController>{};
    for (final line in lines) {
      final remaining = (line['quantity'] as num) - (line['received_quantity'] as num);
      if (remaining > 0) controllers[line['id'] as String] = TextEditingController(text: remaining.toString());
    }
    final note = TextEditingController();
    final accepted = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('ثبت دریافت کالا'),
        content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
          ...controllers.entries.map((entry) {
            final line = lines.firstWhere((i) => i['id'] == entry.key);
            return TextField(
              controller: entry.value,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              decoration: InputDecoration(labelText: '${line['product_name_snapshot']} · مانده ${(line['quantity'] as num) - (line['received_quantity'] as num)}'),
            );
          }),
          TextField(controller: note, decoration: const InputDecoration(labelText: 'یادداشت رسید')),
        ])),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('انصراف')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('تأیید دریافت')),
        ],
      ),
    );
    if (accepted == true) {
      final receiveLines = <Map<String, dynamic>>[];
      for (final entry in controllers.entries) {
        final amount = num.tryParse(entry.value.text);
        if (amount != null && amount > 0) {
          receiveLines.add({'purchase_order_item_id': entry.key, 'quantity': amount});
        }
      }
      if (receiveLines.isEmpty) {
        _toast('حداقل مقدار یک قلم را وارد کنید.');
      } else {
        await _perform(() async {
          await _db.rpc('receive_purchase_order', params: {
            'p_purchase_order_id': order['id'],
            'p_idempotency_key': _newIdempotencyKey(),
            'p_items': receiveLines,
            'p_note': note.text.trim().isEmpty ? null : note.text.trim(),
          });
        }, 'دریافت ثبت و موجودی انبار به‌روزرسانی شد.');
      }
    }
    for (final controller in controllers.values) {
      controller.dispose();
    }
    note.dispose();
  }

  String _status(String status) => const {
    'draft': 'پیش‌نویس',
    'ordered': 'ارسال‌شده',
    'partially_received': 'دریافت مرحله‌ای',
    'received': 'تکمیل‌شده',
    'cancelled': 'لغوشده',
  }[status] ?? status;

  String _money(num value) => '${value.toStringAsFixed(0)} ریال';

  @override
  Widget build(BuildContext context) {
    final supplierNames = {for (final s in _suppliers) s['id'] as String: s['name'] as String};
    return Scaffold(
      appBar: AppBar(
        title: const Text('تأمین‌کنندگان و خرید'),
        actions: [IconButton(onPressed: _loading ? null : _load, icon: const Icon(Icons.refresh))],
        bottom: TabBar(controller: _tabs, tabs: const [
          Tab(icon: Icon(Icons.local_shipping_outlined), text: 'تأمین‌کنندگان'),
          Tab(icon: Icon(Icons.shopping_cart_checkout), text: 'سفارش‌های خرید'),
        ]),
      ),
      floatingActionButton: (_tabs.index == 0 ? can('suppliers.manage') : _canManage)
          ? FloatingActionButton.extended(
              onPressed: _busy ? null : (_tabs.index == 0 ? _createSupplier : _createOrder),
              icon: const Icon(Icons.add),
              label: Text(_tabs.index == 0 ? 'تأمین‌کننده' : 'سفارش خرید'),
            )
          : null,
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(child: Padding(padding: const EdgeInsets.all(24), child: Column(
                  mainAxisSize: MainAxisSize.min, children: [
                    Text(_error!, textAlign: TextAlign.center),
                    TextButton(onPressed: _load, child: const Text('تلاش دوباره')),
                  ],
                )))
              : TabBarView(controller: _tabs, children: [
                  RefreshIndicator(
                    onRefresh: _load,
                    child: ListView(padding: const EdgeInsets.all(16), children: [
                      if (!can('suppliers.read'))
                        const Text('مجوز مشاهده تأمین‌کنندگان فعال نیست.')
                      else if (_suppliers.isEmpty)
                        const Card(child: Padding(padding: EdgeInsets.all(20), child: Text('هنوز تأمین‌کننده‌ای ثبت نشده است.')))
                      else ..._suppliers.map((s) => Card(child: ListTile(
                        leading: const Icon(Icons.local_shipping_outlined),
                        title: Text(s['name'] as String),
                        subtitle: Text([s['phone'], s['email'], s['status'] == 'active' ? 'فعال' : 'بایگانی']
                            .whereType<String>().where((v) => v.isNotEmpty).join(' · ')),
                      ))),
                    ]),
                  ),
                  RefreshIndicator(
                    onRefresh: _load,
                    child: ListView(padding: const EdgeInsets.all(16), children: [
                      if (!_canRead)
                        const Text('مجوز مشاهده سفارش‌های خرید فعال نیست.')
                      else if (_orders.isEmpty)
                        const Card(child: Padding(padding: EdgeInsets.all(20), child: Text('هنوز سفارش خریدی ثبت نشده است.')))
                      else ..._orders.map((order) {
                        final orderItems = _items.where((i) => i['purchase_order_id'] == order['id']).toList();
                        final receipts = _receipts.where((r) => r['purchase_order_id'] == order['id']).toList();
                        final totalQty = orderItems.fold<num>(0, (v, i) => v + (i['quantity'] as num));
                        final receivedQty = orderItems.fold<num>(0, (v, i) => v + (i['received_quantity'] as num));
                        return Card(child: Padding(padding: const EdgeInsets.all(14), child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                            Text(order['order_number'] as String, style: Theme.of(context).textTheme.titleMedium),
                            const SizedBox(height: 4),
                            Text('${supplierNames[order['supplier_id']] ?? 'تأمین‌کننده'} · ${_status(order['status'] as String)}'),
                            const SizedBox(height: 8),
                            Text('مبلغ: ${_money(order['subtotal'] as num)}'),
                            Text('دریافت: $receivedQty از $totalQty'),
                            Text('اقلام: ${orderItems.map((i) => '${i['product_name_snapshot']} (${i['received_quantity']}/${i['quantity']})').join('، ')}'),
                            Text('رسیدها: ${receipts.length}'),
                            if (order['status'] == 'draft' && _canManage)
                              Align(alignment: Alignment.centerLeft, child: TextButton.icon(
                                onPressed: _busy ? null : () => _submitOrder(order),
                                icon: const Icon(Icons.send_outlined), label: const Text('ارسال سفارش'),
                              )),
                            if (['ordered', 'partially_received'].contains(order['status']) && _canReceive)
                              Align(alignment: Alignment.centerLeft, child: FilledButton.tonalIcon(
                                onPressed: _busy ? null : () => _receiveOrder(order),
                                icon: const Icon(Icons.inventory_2_outlined), label: const Text('ثبت دریافت کالا'),
                              )),
                          ],
                        )));
                      }),
                    ]),
                  ),
                ]),
    );
  }
}
