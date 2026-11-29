import 'package:material_ui/material_ui.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../inventory/customers_screen.dart';
import '../inventory/inventory_repository.dart';
import '../inventory/inventory_screen.dart';
import '../tickets/tickets_screen.dart';
import '../workspace/workspace_repository.dart';

class GlobalSearchScreen extends StatefulWidget {
  const GlobalSearchScreen({
    super.key,
    required this.membership,
    required this.branch,
    required this.permissions,
  });

  final BusinessMembership membership;
  final BusinessBranch branch;
  final Set<String> permissions;

  @override
  State<GlobalSearchScreen> createState() => _GlobalSearchScreenState();
}

class _GlobalSearchResult {
  const _GlobalSearchResult({
    required this.type,
    required this.title,
    required this.detail,
  });

  final String type;
  final String title;
  final String detail;
}

class _GlobalSearchScreenState extends State<GlobalSearchScreen> {
  final _controller = TextEditingController();
  final _repository = SupabaseInventoryRepository(Supabase.instance.client);
  List<_GlobalSearchResult> _results = [];
  bool _loading = false;
  bool _searched = false;
  String? _error;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _search([String? value]) async {
    final term = (value ?? _controller.text)
        .trim()
        .replaceAll(RegExp(r'[^A-Za-z0-9\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\s@.+-]'), ' ')
        .replaceAll(RegExp(r'[^A-Za-z0-9\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\s@.+-]'), ' ')
    if (term.length < 2) {
      setState(() {
        _error = 'حداقل دو نویسه وارد کن.';
        _searched = false;
        _results = [];
      });
      return;
    }

    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final client = Supabase.instance.client;
      final found = <_GlobalSearchResult>[];
      final businessId = widget.membership.businessId;

      if (widget.permissions.contains('crm.customers.read')) {
        final rows = await client
            .from('customers')
            .select('name,company_name,phone')
            .eq('business_id', businessId)
            .eq('status', 'active')
            .or('name.ilike.%$term%,company_name.ilike.%$term%,phone.ilike.%$term%')
            .limit(8);
        found.addAll(rows.map((row) => _GlobalSearchResult(
          type: 'مشتری',
          title: row['name'] as String,
          detail: (row['company_name'] as String?) ?? (row['phone'] as String?) ?? 'پرونده مشتری',
        )));
      }

      if (widget.permissions.contains('tickets.read')) {
        final rows = await client
            .from('tickets')
            .select('ticket_number,title,status')
            .eq('business_id', businessId)
            .eq('branch_id', widget.branch.id)
            .isFilter('archived_at', null)
            .or('ticket_number.ilike.%$term%,title.ilike.%$term%')
            .order('updated_at', ascending: false)
            .limit(8);
        found.addAll(rows.map((row) => _GlobalSearchResult(
          type: 'تیکت',
          title: row['title'] as String,
          detail: '${row['ticket_number']} · ${row['status']}',
        )));
      }

      if (widget.permissions.contains('inventory.items.read')) {
        final rows = await client
            .from('products')
            .select('name,sku,barcode')
            .eq('business_id', businessId)
            .eq('status', 'active')
            .or('name.ilike.%$term%,sku.ilike.%$term%,barcode.ilike.%$term%')
            .limit(8);
        found.addAll(rows.map((row) => _GlobalSearchResult(
          type: 'کالا / خدمت',
          title: row['name'] as String,
          detail: (row['sku'] as String?) ?? (row['barcode'] as String?) ?? 'کالا یا خدمت',
        )));
      }

      if (widget.permissions.contains('sales.invoices.read')) {
        final rows = await client
            .from('sales')
            .select('sale_number,customer_name,status')
            .eq('business_id', businessId)
            .eq('branch_id', widget.branch.id)
            .or('sale_number.ilike.%$term%,customer_name.ilike.%$term%')
            .order('created_at', ascending: false)
            .limit(8);
        found.addAll(rows.map((row) => _GlobalSearchResult(
          type: 'فاکتور',
          title: row['sale_number'] as String,
          detail: (row['customer_name'] as String?) ?? (row['status'] as String),
        )));
      }

      if (!mounted) return;
      setState(() {
        _results = found;
        _searched = true;
      });
    } on PostgrestException {
      if (!mounted) return;
      setState(() => _error = 'جست‌وجو انجام نشد؛ دسترسی‌ها یا اتصال را بررسی کن.');
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'ارتباط با سرور برقرار نشد.');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _openResult(_GlobalSearchResult result) {
    if (result.type == 'فاکتور') {
      showDialog<void>(
        context: context,
        builder: (dialogContext) => AlertDialog(
          title: Text('فاکتور ${result.title}'),
          content: Text(result.detail),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dialogContext),
              child: const Text('بستن'),
            ),
          ],
        ),
      );
      return;
    }
    Widget destination;
    switch (result.type) {
      case 'مشتری':
        destination = CustomersScreen(
          businessId: widget.membership.businessId,
          repository: _repository,
          permissions: widget.permissions,
        );
        break;
      case 'تیکت':
        destination = TicketsScreen(
          membership: widget.membership,
          branchId: widget.branch.id,
          permissions: widget.permissions,
        );
        break;
      default:
        destination = InventoryScreen(
          membership: widget.membership,
          branch: widget.branch,
          repository: _repository,
          permissions: widget.permissions,
        );
    }
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => destination));
  }

  IconData _iconFor(String type) {
    switch (type) {
      case 'مشتری': return Icons.people_alt_outlined;
      case 'تیکت': return Icons.support_agent_outlined;
      case 'فاکتور': return Icons.receipt_long_outlined;
      default: return Icons.inventory_2_outlined;
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('جست‌وجوی سراسری')),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(18),
          children: [
            const Text(
              'در داده‌های قابل دسترس فضای کاری جست‌وجو کن.',
              style: TextStyle(color: Colors.white70),
            ),
            const SizedBox(height: 14),
            TextField(
              controller: _controller,
              textInputAction: TextInputAction.search,
              onSubmitted: _search,
              decoration: InputDecoration(
                labelText: 'نام مشتری، تیکت، کالا یا شماره فاکتور',
                prefixIcon: const Icon(Icons.search),
                suffixIcon: IconButton(
                  tooltip: 'پاک کردن',
                  onPressed: () {
                    _controller.clear();
                    setState(() {
                      _results = [];
                      _searched = false;
                      _error = null;
                    });
                  },
                  icon: const Icon(Icons.close),
                ),
              ),
            ),
            const SizedBox(height: 10),
            FilledButton.icon(
              onPressed: _loading ? null : () => _search(),
              icon: _loading
                  ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                  : const Icon(Icons.search),
              label: Text(_loading ? 'در حال جست‌وجو...' : 'جست‌وجو'),
            ),
            if (_error != null) ...[
              const SizedBox(height: 12),
              Text(_error!, style: const TextStyle(color: Colors.orangeAccent)),
            ],
            if (_searched && _results.isEmpty && _error == null) ...[
              const SizedBox(height: 24),
              const Center(child: Text('نتیجه‌ای در محدوده دسترسی شما پیدا نشد.')),
            ],
            if (_results.isNotEmpty) ...[
              const SizedBox(height: 22),
              Text('نتایج: ${_results.length}', style: Theme.of(context).textTheme.titleMedium),
              const SizedBox(height: 10),
              ..._results.map((result) => Card(
                child: ListTile(
                  leading: Icon(_iconFor(result.type), color: const Color(0xFF00D8E8)),
                  title: Text(result.title),
                  subtitle: Text('${result.type} · ${result.detail}'),
                  trailing: const Icon(Icons.arrow_forward_ios, size: 15),
                  onTap: () => _openResult(result),
                ),
              )),
            ],
          ],
        ),
      ),
    );
  }
}
