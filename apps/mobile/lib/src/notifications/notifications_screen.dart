import 'package:material_ui/material_ui.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../workspace/workspace_repository.dart';

class NotificationsScreen extends StatefulWidget {
 const NotificationsScreen({super.key,required this.membership});
 final BusinessMembership membership;
 @override
 State<NotificationsScreen> createState()=>_NotificationsScreenState();
}
class _NotificationsScreenState extends State<NotificationsScreen> {
 final _db=Supabase.instance.client;
 bool _loading=true;
 String? _error;
 RealtimeChannel? _notificationChannel;
 List<Map<String,dynamic>> _items=[];
 @override
 void initState(){
  super.initState();
  _load();
  _subscribeToChanges();
 }
 void _subscribeToChanges() {
  final userId=_db.auth.currentUser?.id;
  if(userId==null)return;
  _notificationChannel=_db.channel('notifications:${widget.membership.businessId}:$userId')
   .onPostgresChanges(
    event:PostgresChangeEvent.all,
    schema:'public',
    table:'notifications',
    filter:PostgresChangeFilter(
     type:PostgresChangeFilterType.eq,
     column:'business_id',
     value:widget.membership.businessId,
    ),
    callback:(_)=>_load(),
   ).subscribe();
 }
 @override
 void dispose(){
  final channel=_notificationChannel;
  if(channel!=null){_db.removeChannel(channel);}
  super.dispose();
 }
 Future<void> _load() async {
  final userId=_db.auth.currentUser?.id;
  if(userId==null){setState((){_loading=false;_error='برای مشاهده اعلان‌ها ابتدا وارد حساب شوید.';});return;}
  setState((){_loading=true;_error=null;});
  try {
   final rows=await _db.from('notifications').select('id,notification_type,title,body,created_at,read_at')
    .eq('business_id',widget.membership.businessId).eq('user_id',userId)
    .order('created_at',ascending:false).limit(100);
   if(!mounted)return;
   setState((){_items=List<Map<String,dynamic>>.from(rows);_loading=false;});
  } catch (_) {
   if(!mounted)return;
   setState((){_loading=false;_error='دریافت اعلان‌ها انجام نشد. اتصال و دسترسی را بررسی کنید.';});
  }
 }
 Future<void> _markRead(Map<String,dynamic> item) async {
  final userId=_db.auth.currentUser?.id;
  if(userId==null||item['read_at']!=null)return;
  try {
   await _db.from('notifications').update({'read_at':DateTime.now().toUtc().toIso8601String()})
    .eq('id',item['id']).eq('business_id',widget.membership.businessId)
    .eq('user_id',userId).isFilter('read_at',null);
   await _load();
  } catch (_) {
   if(!mounted)return;
   ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content:Text('به‌روزرسانی وضعیت اعلان انجام نشد.')));
  }
 }
 IconData _icon(String type)=>type=='ticket'?Icons.support_agent_outlined:type=='task'?Icons.task_alt_outlined:Icons.receipt_long_outlined;
 String _date(dynamic value) {
  final parsed=DateTime.tryParse(value?.toString()??'');
  if(parsed==null)return '';
  final local=parsed.toLocal();
  final day=local.day.toString().padLeft(2,'0'),month=local.month.toString().padLeft(2,'0');
  return '$day/$month/${local.year}  ${local.hour.toString().padLeft(2,'0')}:${local.minute.toString().padLeft(2,'0')}';
 }
 @override
 Widget build(BuildContext context) {
  final unread=_items.where((item)=>item['read_at']==null).length;
  return Scaffold(
   appBar:AppBar(title:const Text('مرکز اعلان‌ها'),actions:[IconButton(tooltip:'بروزرسانی',onPressed:_loading?null:_load,icon:const Icon(Icons.refresh))]),
   body:_loading?const Center(child:CircularProgressIndicator())
    :_error!=null?Center(child:Padding(padding:const EdgeInsets.all(24),child:Column(mainAxisSize:MainAxisSize.min,children:[
      Text(_error!,textAlign:TextAlign.center),TextButton(onPressed:_load,child:const Text('تلاش دوباره'))])))
    :_items.isEmpty?const Center(child:Text('اعلان تازه‌ای وجود ندارد.'))
    :RefreshIndicator(onRefresh:_load,child:ListView(padding:const EdgeInsets.all(14),children:[
      Padding(padding:const EdgeInsets.fromLTRB(4,4,4,12),child:Text('$unread اعلان خوانده‌نشده',style:Theme.of(context).textTheme.titleSmall)),
      ..._items.map((item){
       final read=item['read_at']!=null;
       return Card(child:ListTile(
        leading:CircleAvatar(child:Icon(_icon(item['notification_type']?.toString()??''))),
        title:Text(item['title']?.toString()??'',style:TextStyle(fontWeight:read?FontWeight.normal:FontWeight.bold)),
        subtitle:Padding(padding:const EdgeInsets.only(top:6),child:Text('${item['body']??''}\n${_date(item['created_at'])}')),
        isThreeLine:true,
        trailing:read?const Icon(Icons.done,color:Colors.white54):IconButton(
         tooltip:'علامت‌گذاری به‌عنوان خوانده‌شده',onPressed:()=>_markRead(item),icon:const Icon(Icons.mark_email_read_outlined)),
        onTap:read?null:()=>_markRead(item),
       ));
      }),
    ])),
  );
 }
}
