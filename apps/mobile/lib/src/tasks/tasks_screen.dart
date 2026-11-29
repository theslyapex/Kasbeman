// ignore_for_file: prefer_interpolation_to_compose_strings, curly_braces_in_flow_control_structures

import 'package:material_ui/material_ui.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../workspace/workspace_repository.dart';

class TasksScreen extends StatefulWidget {
 const TasksScreen({super.key,required this.membership,required this.branchId,required this.permissions});
 final BusinessMembership membership;
 final String branchId;
 final Set<String> permissions;
 @override
 State<TasksScreen> createState()=>_TasksScreenState();
}

class _TasksScreenState extends State<TasksScreen>{
 final _db=Supabase.instance.client;
 bool _loading=true,_busy=false;
 String? _error;
 String _filter='all';
 String _scope='all';
 bool _calendarMode=false;
 DateTime _selectedDay=DateTime.now();
 List<Map<String,dynamic>> _tasks=[],_members=[];
 String get _businessId=>widget.membership.businessId;
 bool can(String key)=>widget.permissions.contains(key);
 static const statuses={'todo':'برای انجام','in_progress':'در حال انجام','done':'تکمیل‌شده','cancelled':'لغوشده'};
 static const priorities={'low':'کم','normal':'عادی','high':'زیاد','urgent':'فوری'};

 @override
 void initState(){super.initState();_load();}

 Future<void> _load() async {
  if(!can('tasks.read')){setState((){_loading=false;_error='مجوز مشاهده وظایف برای این شعبه فعال نیست.';});return;}
  setState((){_loading=true;_error=null;});
  try{
   final rows=await _db.from('tasks').select('id,business_id,branch_id,title,description,status,priority,assignee_user_id,customer_id,ticket_id,due_at,reminder_at,completed_at,created_by,created_at,updated_at')
    .eq('business_id',_businessId).isFilter('archived_at',null)
    .or('branch_id.is.null,branch_id.eq.${widget.branchId}')
    .order('due_at',ascending:true).limit(200);
   final members=can('tasks.assign')
    ?await _db.from('business_members').select('user_id,role_key,status').eq('business_id',_businessId).eq('status','active')
    :<Map<String,dynamic>>[];
   if(!mounted)return;
   setState((){_tasks=List<Map<String,dynamic>>.from(rows);_members=List<Map<String,dynamic>>.from(members);_loading=false;});
  }catch(_){
   if(!mounted)return;
   setState((){_loading=false;_error='دریافت وظایف انجام نشد. اتصال و دسترسی را بررسی کنید.';});
  }
 }

 Future<void> _run(Future<void> Function() task,String message) async {
  setState(()=>_busy=true);
  try{await task();if(!mounted)return;_toast(message);await _load();}
  on PostgrestException catch(e){if(mounted)_toast(e.code=='42501'?'این عملیات با مجوزهای فعلی مجاز نیست.':'عملیات انجام نشد؛ اطلاعات را بررسی کنید.');}
  catch(_){if(mounted)_toast('عملیات انجام نشد. دوباره تلاش کنید.');}
  finally{if(mounted)setState(()=>_busy=false);}
 }
 void _toast(String value)=>ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(value)));

 Future<DateTime?> _pickDateTime(DateTime? initial) async {
  final now=DateTime.now();
  final date=await showDatePicker(context:context,initialDate:initial??now,firstDate:DateTime(now.year-1),lastDate:DateTime(now.year+10));
  if(!mounted||date==null)return null;
  final time=await showTimePicker(context:context,initialTime:TimeOfDay.fromDateTime(initial??now));
  if(!mounted||time==null)return null;
  return DateTime(date.year,date.month,date.day,time.hour,time.minute);
 }
 String _date(dynamic value){
  final parsed=DateTime.tryParse(value?.toString()??'')?.toLocal();
  if(parsed==null)return 'بدون موعد';
  return parsed.year.toString()+'/'+parsed.month.toString().padLeft(2,'0')+'/'+parsed.day.toString().padLeft(2,'0')+'  '+parsed.hour.toString().padLeft(2,'0')+':'+parsed.minute.toString().padLeft(2,'0');
 }

 String _dayLabel(DateTime value)=>value.year.toString()+'/'+value.month.toString().padLeft(2,'0')+'/'+value.day.toString().padLeft(2,'0');

 Future<void> _create() async {
  final title=TextEditingController(),description=TextEditingController();
  var priority='normal',assignee='';
  DateTime? dueAt,reminderAt;
  final ok=await showDialog<bool>(context:context,builder:(ctx)=>StatefulBuilder(builder:(ctx,setDialog)=>AlertDialog(
   title:const Text('وظیفه جدید'),
   content:SingleChildScrollView(child:Column(mainAxisSize:MainAxisSize.min,children:[
    TextField(controller:title,maxLength:200,decoration:const InputDecoration(labelText:'عنوان وظیفه')),
    const SizedBox(height:8),
    TextField(controller:description,minLines:2,maxLines:4,maxLength:5000,decoration:const InputDecoration(labelText:'توضیحات')),
    const SizedBox(height:8),
    DropdownButtonFormField<String>(initialValue:priority,decoration:const InputDecoration(labelText:'اولویت'),
     items:priorities.entries.map((e)=>DropdownMenuItem(value:e.key,child:Text(e.value))).toList(),
     onChanged:(v)=>setDialog(()=>priority=v??'normal')),
    if(can('tasks.assign')) ...[
     const SizedBox(height:8),
     DropdownButtonFormField<String>(initialValue:assignee,decoration:const InputDecoration(labelText:'مسئول'),
      items:[const DropdownMenuItem(value:'',child:Text('بدون مسئول')),..._members.map((m)=>DropdownMenuItem(value:m['user_id'] as String,child:Text((m['role_key'] as String)+' · '+(m['user_id'] as String).substring(0,8))))],
      onChanged:(v)=>setDialog(()=>assignee=v??'')),
    ],
    const SizedBox(height:8),
    OutlinedButton.icon(onPressed:()async{final v=await _pickDateTime(dueAt);if(v!=null)setDialog(()=>dueAt=v);},icon:const Icon(Icons.event),label:Text(dueAt==null?'تعیین موعد انجام':'موعد: '+_date(dueAt!.toIso8601String()))),
    OutlinedButton.icon(onPressed:dueAt==null?null:()async{final v=await _pickDateTime(reminderAt);if(v!=null)setDialog(()=>reminderAt=v);},icon:const Icon(Icons.notifications_active_outlined),label:Text(reminderAt==null?'تعیین زمان یادآوری':'یادآوری: '+_date(reminderAt!.toIso8601String()))),
   ])),
   actions:[TextButton(onPressed:()=>Navigator.pop(ctx,false),child:const Text('انصراف')),FilledButton(onPressed:()=>Navigator.pop(ctx,true),child:const Text('ثبت وظیفه'))],
  )));
  if(ok==true){
   if(title.text.trim().length<3){_toast('عنوان وظیفه باید حداقل ۳ نویسه باشد.');}
   else if(reminderAt!=null&&(dueAt==null||reminderAt!.isAfter(dueAt!))){_toast('زمان یادآوری باید قبل از موعد انجام باشد.');}
   else await _run(()async{
    final uid=_db.auth.currentUser?.id;if(uid==null)throw StateError('Authentication required');
    await _db.from('tasks').insert({
     'business_id':_businessId,'branch_id':widget.branchId,'title':title.text.trim(),
     'description':description.text.trim().isEmpty?null:description.text.trim(),
     'priority':priority,'assignee_user_id':assignee.isEmpty?null:assignee,
     'due_at':dueAt?.toUtc().toIso8601String(),'reminder_at':reminderAt?.toUtc().toIso8601String(),
     'created_by':uid,
    });
   },'وظیفه ثبت شد.');
  }
  title.dispose();description.dispose();
 }

 Future<void> _changeStatus(Map<String,dynamic> task,String status) async {
  await _run(()async{
   await _db.from('tasks').update({'status':status}).eq('business_id',_businessId).eq('id',task['id']).isFilter('archived_at',null);
  },'وضعیت وظیفه به‌روزرسانی شد.');
 }

 Future<void> _assign(Map<String,dynamic> task,String userId) async {
  await _run(()async{
   await _db.from('tasks').update({'assignee_user_id':userId.isEmpty?null:userId}).eq('business_id',_businessId).eq('id',task['id']).isFilter('archived_at',null);
  },'مسئول وظیفه تغییر کرد.');
 }

 Future<void> _archive(Map<String,dynamic> task) async {
  final ok=await showDialog<bool>(context:context,builder:(ctx)=>AlertDialog(title:const Text('بایگانی وظیفه؟'),
   content:const Text('این وظیفه از فهرست فعال خارج می‌شود.'),
   actions:[TextButton(onPressed:()=>Navigator.pop(ctx,false),child:const Text('انصراف')),FilledButton(onPressed:()=>Navigator.pop(ctx,true),child:const Text('بایگانی'))]));
  if(ok==true)await _run(()async{
   await _db.from('tasks').update({'archived_at':DateTime.now().toUtc().toIso8601String()})
    .eq('business_id',_businessId).eq('id',task['id']).isFilter('archived_at',null);
  },'وظیفه بایگانی شد.');
 }

 Future<void> _details(Map<String,dynamic> task) async {
  await showModalBottomSheet<void>(context:context,isScrollControlled:true,builder:(ctx)=>SafeArea(child:Padding(
   padding:EdgeInsets.fromLTRB(18,18,18,MediaQuery.of(ctx).viewInsets.bottom+18),
   child:SingleChildScrollView(child:Column(crossAxisAlignment:CrossAxisAlignment.stretch,mainAxisSize:MainAxisSize.min,children:[
    Text(task['title'] as String,style:Theme.of(ctx).textTheme.titleLarge),
    const SizedBox(height:8),
    Text((task['description'] as String?)??'توضیحی ثبت نشده است.',style:const TextStyle(height:1.7,color:Colors.white70)),
    const SizedBox(height:12),
    Text('موعد انجام: '+_date(task['due_at']),style:const TextStyle(color:Colors.white70)),
    Text('یادآوری: '+_date(task['reminder_at']),style:const TextStyle(color:Colors.white70)),
    Text('اولویت: '+(priorities[task['priority']]??task['priority'] as String),style:const TextStyle(color:Colors.white70)),
    const SizedBox(height:12),
    if(can('tasks.update'))DropdownButtonFormField<String>(initialValue:task['status'] as String,decoration:const InputDecoration(labelText:'وضعیت'),
     items:statuses.entries.map((e)=>DropdownMenuItem(value:e.key,child:Text(e.value))).toList(),
     onChanged:_busy?null:(v){if(v!=null){Navigator.pop(ctx);_changeStatus(task,v);}}),
    if(can('tasks.assign'))DropdownButtonFormField<String>(initialValue:(task['assignee_user_id'] as String?)??'',decoration:const InputDecoration(labelText:'مسئول'),
     items:[const DropdownMenuItem(value:'',child:Text('بدون مسئول')),..._members.map((m)=>DropdownMenuItem(value:m['user_id'] as String,child:Text((m['role_key'] as String)+' · '+(m['user_id'] as String).substring(0,8))))],
     onChanged:_busy?null:(v){if(v!=null){Navigator.pop(ctx);_assign(task,v);}}),
    if(can('tasks.archive')&&task['status']!='todo'&&task['status']!='in_progress')
     OutlinedButton.icon(onPressed:(){Navigator.pop(ctx);_archive(task);},icon:const Icon(Icons.archive_outlined),label:const Text('بایگانی وظیفه')),
   ])),
  )));
 }

 @override
 Widget build(BuildContext context){
  final uid=_db.auth.currentUser?.id;
  final filtered=_tasks.where((t)=>
   (_filter=='all'||t['status']==_filter)&&
   (_scope=='all'||(_scope=='mine'&&t['assignee_user_id']==uid)||(_scope=='created'&&t['created_by']==uid))
  ).toList();
  final shown=_calendarMode?filtered.where((t){
   final due=DateTime.tryParse(t['due_at']?.toString()??'')?.toLocal();
   return due!=null&&due.year==_selectedDay.year&&due.month==_selectedDay.month&&due.day==_selectedDay.day;
  }).toList():filtered;
  return Scaffold(
   appBar:AppBar(title:const Text('وظایف و یادآورها'),actions:[IconButton(onPressed:_loading?null:_load,icon:const Icon(Icons.refresh))]),
   floatingActionButton:can('tasks.create')?FloatingActionButton.extended(onPressed:_busy?null:_create,icon:const Icon(Icons.add),label:const Text('وظیفه جدید')):null,
   body:_loading?const Center(child:CircularProgressIndicator())
    :_error!=null?Center(child:Padding(padding:const EdgeInsets.all(24),child:Column(mainAxisSize:MainAxisSize.min,children:[Text(_error!,textAlign:TextAlign.center),TextButton(onPressed:_load,child:const Text('تلاش دوباره'))])))
    :RefreshIndicator(onRefresh:_load,child:ListView(padding:const EdgeInsets.fromLTRB(14,12,14,100),children:[
     Card(child:Padding(padding:const EdgeInsets.all(14),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Text(widget.membership.businessName,style:Theme.of(context).textTheme.titleMedium),
      const SizedBox(height:10),
      Wrap(spacing:8,runSpacing:8,children:[
       ChoiceChip(label:const Text('همه وظایف'),selected:_scope=='all',onSelected:(_)=>setState(()=>_scope='all')),
       ChoiceChip(label:const Text('مسئولیت من'),selected:_scope=='mine',onSelected:(_)=>setState(()=>_scope='mine')),
       ChoiceChip(label:const Text('ایجادشده توسط من'),selected:_scope=='created',onSelected:(_)=>setState(()=>_scope='created')),
      ]),
      const SizedBox(height:10),
      Wrap(spacing:8,children:[
       ChoiceChip(label:const Text('فهرست'),selected:!_calendarMode,onSelected:(_)=>setState(()=>_calendarMode=false)),
       ChoiceChip(label:const Text('تقویم روزانه'),selected:_calendarMode,onSelected:(_)=>setState(()=>_calendarMode=true)),
      ]),
      if(_calendarMode)Padding(padding:const EdgeInsets.only(top:10),child:Row(children:[
       IconButton(onPressed:()=>setState(()=>_selectedDay=_selectedDay.subtract(const Duration(days:1))),icon:const Icon(Icons.chevron_right)),
       Expanded(child:Text(_dayLabel(_selectedDay),textAlign:TextAlign.center,style:const TextStyle(fontWeight:FontWeight.w700))),
       IconButton(onPressed:()=>setState(()=>_selectedDay=_selectedDay.add(const Duration(days:1))),icon:const Icon(Icons.chevron_left)),
       TextButton(onPressed:()=>setState(()=>_selectedDay=DateTime.now()),child:const Text('امروز')),
      ])),
      const SizedBox(height:8),
      DropdownButtonFormField<String>(initialValue:_filter,decoration:const InputDecoration(labelText:'فیلتر وضعیت'),
       items:[const DropdownMenuItem(value:'all',child:Text('همه وضعیت‌ها')),...statuses.entries.map((e)=>DropdownMenuItem(value:e.key,child:Text(e.value)))],
       onChanged:(v)=>setState(()=>_filter=v??'all')),
     ]))),
     if(shown.isEmpty)Card(child:Padding(padding:const EdgeInsets.all(24),child:Text(_calendarMode?'برای این روز وظیفه زمان‌بندی‌شده‌ای وجود ندارد.':'وظیفه‌ای برای نمایش وجود ندارد.',textAlign:TextAlign.center))),
     ...shown.map((task)=>Card(child:ListTile(
      leading:Icon(task['status']=='done'?Icons.task_alt:Icons.assignment_outlined,color:const Color(0xFF00D8E8)),
      title:Text(task['title'] as String,style:const TextStyle(fontWeight:FontWeight.w700)),
      subtitle:Padding(padding:const EdgeInsets.only(top:6),child:Text((statuses[task['status']]??task['status'] as String)+' · '+_date(task['due_at'])+'\nاولویت: '+(priorities[task['priority']]??task['priority'] as String))),
      isThreeLine:true,onTap:()=>_details(task),
      trailing:can('tasks.update')?PopupMenuButton<String>(enabled:!_busy,onSelected:(v)=>_changeStatus(task,v),itemBuilder:(_)=>statuses.entries.map((e)=>PopupMenuItem(value:e.key,child:Text(e.value))).toList()):const Icon(Icons.chevron_left),
     ))),
    ])),
  );
 }
}
