import 'package:material_ui/material_ui.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

class BusinessSettingsScreen extends StatefulWidget {
  const BusinessSettingsScreen({
    super.key,
    required this.businessId,
    required this.canManage,
  });

  final String businessId;
  final bool canManage;

  @override
  State<BusinessSettingsScreen> createState() => _BusinessSettingsScreenState();
}

class _BusinessSettingsScreenState extends State<BusinessSettingsScreen> {
  late Future<Map<String, dynamic>> _business;

  @override
  void initState() {
    super.initState();
    _business = _load();
  }

  Future<Map<String, dynamic>> _load() async {
    final row = await Supabase.instance.client
        .from('businesses')
        .select('name,slug')
        .eq('id', widget.businessId)
        .single();
    return Map<String, dynamic>.from(row);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('تنظیمات کسب‌وکار')),
      body: FutureBuilder<Map<String, dynamic>>(
        future: _business,
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator());
          }
          if (snapshot.hasError || !snapshot.hasData) {
            return Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Text('دریافت اطلاعات کسب‌وکار ناموفق بود.'),
                  TextButton(
                    onPressed: () => setState(() => _business = _load()),
                    child: const Text('تلاش دوباره'),
                  ),
                ],
              ),
            );
          }
          return _BusinessSettingsForm(
            businessId: widget.businessId,
            name: snapshot.data!['name'] as String,
            slug: snapshot.data!['slug'] as String,
            canManage: widget.canManage,
          );
        },
      ),
    );
  }
}

class _BusinessSettingsForm extends StatefulWidget {
  const _BusinessSettingsForm({
    required this.businessId,
    required this.name,
    required this.slug,
    required this.canManage,
  });

  final String businessId;
  final String name;
  final String slug;
  final bool canManage;

  @override
  State<_BusinessSettingsForm> createState() => _BusinessSettingsFormState();
}

class _BusinessSettingsFormState extends State<_BusinessSettingsForm> {
  final _formKey = GlobalKey<FormState>();
  late final TextEditingController _name;
  late final TextEditingController _slug;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _name = TextEditingController(text: widget.name);
    _slug = TextEditingController(text: widget.slug);
  }

  @override
  void dispose() {
    _name.dispose();
    _slug.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() => _saving = true);
    try {
      await Supabase.instance.client
          .from('businesses')
          .update({
            'name': _name.text.trim(),
            'slug': _slug.text.trim().toLowerCase(),
            'updated_at': DateTime.now().toUtc().toIso8601String(),
          })
          .eq('id', widget.businessId)
          .select('id')
          .single();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('تنظیمات کسب‌وکار ذخیره شد.')),
      );
    } on PostgrestException catch (error) {
      if (!mounted) return;
      final message = error.code == '23505'
          ? 'این شناسه لاتین قبلاً استفاده شده است.'
          : error.code == '42501'
              ? 'مجوز مدیریت تنظیمات را نداری.'
              : 'ذخیره تنظیمات انجام نشد.';
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(message)),
      );
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('ارتباط با سرور برقرار نشد.')),
      );
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Form(
              key: _formKey,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text('اطلاعات عمومی',
                      style: Theme.of(context).textTheme.titleLarge),
                  const SizedBox(height: 8),
                  const Text('نام و شناسه لاتین فضای کاری را مدیریت کن.'),
                  const SizedBox(height: 18),
                  TextFormField(
                    controller: _name,
                    enabled: widget.canManage && !_saving,
                    maxLength: 160,
                    decoration: const InputDecoration(labelText: 'نام کسب‌وکار'),
                    validator: (value) => (value?.trim().length ?? 0) < 2
                        ? 'نام باید حداقل ۲ نویسه باشد.'
                        : null,
                  ),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _slug,
                    enabled: widget.canManage && !_saving,
                    maxLength: 63,
                    textDirection: TextDirection.ltr,
                    decoration: const InputDecoration(labelText: 'شناسه لاتین'),
                    validator: (value) {
                      final slug = value?.trim() ?? '';
                      return RegExp(r'^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$')
                              .hasMatch(slug)
                          ? null
                          : 'از حروف کوچک انگلیسی، عدد و خط تیره استفاده کن.';
                    },
                  ),
                  if (!widget.canManage)
                    const Padding(
                      padding: EdgeInsets.only(top: 12),
                      child: Text(
                        'برای تغییر این اطلاعات، مجوز business.settings.manage لازم است.',
                      ),
                    ),
                  if (widget.canManage) ...[
                    const SizedBox(height: 18),
                    FilledButton(
                      onPressed: _saving ? null : _save,
                      child: Text(_saving ? 'در حال ذخیره...' : 'ذخیره تنظیمات'),
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }
}
