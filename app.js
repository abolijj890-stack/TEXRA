const SUPABASE_URL='https://tmyjubzteykpthtrroef.supabase.co';
const SUPABASE_KEY='sb_publishable_7Q27_Dpb7msTgltOYh7BKQ_yQJyzKHB';
const ACTIVE_ACCOUNT_SLOT=localStorage.getItem('texra-active-account')==='second'?'second':'main';
const ACTIVE_AUTH_STORAGE_KEY=ACTIVE_ACCOUNT_SLOT==='second'?'texra-auth-v2':'texra-auth-v1';
const client=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{storageKey:ACTIVE_AUTH_STORAGE_KEY,persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'implicit'}});
const $=id=>document.getElementById(id);
// Keep the account manager responsive even if another startup handler fails.
document.addEventListener('click',event=>{const trigger=event.target?.closest?.('#manageAccountsBtn');if(!trigger)return;event.preventDefault();event.stopPropagation();openTexraAccountManager()},true);
let currentUser=null,activeChat=-1,activeChatId=null,currentFilter='all',chats=[],selectedMessageIndex=null,pendingMessageOperation=null,replyTarget=null,realtimeChannel=null,openedProfile=null,openedProfileIsMine=false,selectedProfileChannel=null;
let publicChannelProfilePreviousIndex=-1,publicChannelProfilePreviousId=null,publicChannelProfileTempId=null;
let blockedUserIds=new Set();
let texraPrivacySettings={last_seen_visibility:'everyone',typing_enabled:true};
let activeMessageChannel=null,activeMessageChannelConversationId=null;
let realtimeRecoveryTimer=null,realtimeRecoveryAttempt=0,realtimeLifecycleBound=false;
let activeTypingChannel=null,activeTypingConversationId=null,typingChannelReady=false,typingBroadcastActive=false,typingLastSentAt=0,typingStopTimer=null,typingRemoteTimer=null;
let messageToAnimateId=null;
let lastRenderedConversationId=null,lastRenderedMessagesSignature=null;
let texraPresenceChannel=null;
const texraOnlineUsers=new Set();
const texraLastSeenCache=new Map();
let presenceLifecycleBound=false;
let lastSeenHeartbeatTimer=null;
async function refreshTexraOnlineUsers(){
 const previouslyOnline=new Set(texraOnlineUsers);
 const onlineUsers=new Map();
 if(texraPresenceChannel){
  const state=texraPresenceChannel.presenceState()||{};
  Object.values(state).flat().forEach(p=>{
   if(p?.user_id&&p.privacy_visibility!=='nobody')onlineUsers.set(String(p.user_id),true);
  });
 }
 texraOnlineUsers.clear();
 onlineUsers.forEach((_,uid)=>texraOnlineUsers.add(uid));
 updateActiveChatStatus();
 updateOpenedProfilePresence();
 const chat=activeConversation();
 if(chat?.type==='personal'&&chat.otherUserId){
  const uid=String(chat.otherUserId);
  if(previouslyOnline.has(uid)&&!texraOnlineUsers.has(uid))loadChatLastSeen(chat,true);
 }
}
function formatTexraLastSeen(value){
 const date=new Date(value);
 if(!value||Number.isNaN(date.getTime()))return 'آخرین بازدید نامشخص';
 const now=new Date();
 const time=date.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',hour12:false});
 const dayKey=d=>d.getFullYear()+'-'+d.getMonth()+'-'+d.getDate();
 const todayKey=dayKey(now);
 const yesterday=new Date(now.getFullYear(),now.getMonth(),now.getDate()-1);
 const seenKey=dayKey(date);
 if(seenKey===todayKey)return 'آخرین بازدید ساعت '+time;
 if(seenKey===dayKey(yesterday))return 'آخرین بازدید دیروز ساعت '+time;
 const dateLabel=new Intl.DateTimeFormat('fa-IR',{day:'numeric',month:'long'}).format(date);
 return 'آخرین بازدید '+dateLabel+' ساعت '+time;
}
function renderActiveChatStatus(chat){
 const el=$('activeStatus');if(!el)return;
 el.classList.remove('status-online','status-offline');
 if(!chat){el.textContent='برای شروع، مخاطبی پیدا کن';return}
 if(chat.type==='saved'){el.textContent='فضای خصوصی شما';return}
  if(chat.type!=='personal'){const count=Number(chat.memberCount);el.textContent=chat.type==='groups'?'گفتگوی گروهی':(Number.isFinite(count)&&count>=0?count.toLocaleString('fa-IR')+' عضو':'کانال');return}
 if(chat.isSystemNotificationAccount){el.textContent='اعلان سرویس';return}
 const uid=String(chat.otherUserId||'');
 if(uid&&texraOnlineUsers.has(uid)){
  el.textContent='آنلاین';el.classList.add('status-online');return;
 }
 const last=chat.lastSeenAt||texraLastSeenCache.get(uid);
 el.textContent=formatTexraLastSeen(last);
 el.classList.add('status-offline');
}
function updateActiveChatStatus(){renderActiveChatStatus(activeConversation())}
function updateOpenedProfilePresence(){
 const el=$('profilePresence'),uid=String(openedProfile?.user_id||'');
 if(!el||!uid||openedProfileIsMine)return;
 if(String(openedProfile?.username||'').replace(/^@/,'').toLowerCase()==='texra_system'){
  el.textContent='● اعلان سرویس';el.style.color='#24A1DE';el.classList.remove('profile-status-online','profile-status-offline');return;
 }
 if(texraOnlineUsers.has(uid)){
  el.textContent='● آنلاین';el.style.color='#20b86a';el.classList.add('profile-status-online');el.classList.remove('profile-status-offline');return;
 }
 const last=texraLastSeenCache.get(uid)||openedProfile?.last_seen_at||null;
 el.textContent='● '+formatTexraLastSeen(last);
 el.style.color='#9299a3';el.classList.add('profile-status-offline');el.classList.remove('profile-status-online');
}
async function loadProfileLastSeen(userId,forceRefresh=false){
 const uid=String(userId||'');if(!uid)return;
 if(String(openedProfile?.username||'').replace(/^@/,'').toLowerCase()==='texra_system'){updateOpenedProfilePresence();return}
 if(texraOnlineUsers.has(uid)){updateOpenedProfilePresence();return}
 if(!forceRefresh&&texraLastSeenCache.has(uid)){if(openedProfile?.user_id===uid)openedProfile.last_seen_at=texraLastSeenCache.get(uid);updateOpenedProfilePresence();return}
 const {data,error}=await client.from('texra_user_presence').select('last_seen_at').eq('user_id',uid).maybeSingle();
 if(error){console.warn('[TEXRA Presence] profile last seen read:',error.message);return}
 const value=data?.last_seen_at||null;
 if(value)texraLastSeenCache.set(uid,value);else texraLastSeenCache.delete(uid);
 if(openedProfile?.user_id===uid)openedProfile.last_seen_at=value;
 updateOpenedProfilePresence();
}
async function loadChatLastSeen(chat,forceRefresh=false){
 if(!chat||chat.type!=='personal'||!chat.otherUserId||chat.isSystemNotificationAccount)return;
 const uid=String(chat.otherUserId);
 if(texraOnlineUsers.has(uid)){updateActiveChatStatus();return}
 if(!forceRefresh&&texraLastSeenCache.has(uid)){chat.lastSeenAt=texraLastSeenCache.get(uid);updateActiveChatStatus();return}
 const {data,error}=await client.from('texra_user_presence').select('last_seen_at').eq('user_id',uid).maybeSingle();
 if(error){console.warn('[TEXRA Presence] last seen read:',error.message);updateActiveChatStatus();return}
 const value=data?.last_seen_at||null;
 if(value)texraLastSeenCache.set(uid,value);else texraLastSeenCache.delete(uid);
 chat.lastSeenAt=value;updateActiveChatStatus();
}
let lastSeenWritePromise=null;
async function saveOwnLastSeen(){
 if(!currentUser?.id)return;
 if(lastSeenWritePromise)return lastSeenWritePromise;
 const uid=String(currentUser.id);
 const stamp=new Date().toISOString();
 lastSeenWritePromise=(async()=>{
  const {data,error}=await client.from('texra_user_presence').upsert({user_id:uid,last_seen_at:stamp},{onConflict:'user_id'}).select('user_id').maybeSingle();
  if(error){console.warn('[TEXRA Presence] last seen update failed:',error.message);return}
  if(!data?.user_id){console.warn('[TEXRA Presence] last seen was not saved: no matching profile row for',uid);return}
  texraLastSeenCache.set(uid,stamp);
 })();
 try{await lastSeenWritePromise}finally{lastSeenWritePromise=null}
}
async function setOwnPresenceVisible(visible){
 if(!texraPresenceChannel||!currentUser?.id)return;
 if(visible){
  if(texraPrivacySettings.last_seen_visibility==='nobody'){
   try{await texraPresenceChannel.untrack()}catch(error){console.warn('[TEXRA Presence] untrack failed:',error?.message||error)}
   return;
  }
  try{await texraPresenceChannel.track({user_id:currentUser.id,online_at:new Date().toISOString(),privacy_visibility:texraPrivacySettings.last_seen_visibility||'everyone'})}
  catch(error){console.warn('[TEXRA Presence] track failed:',error?.message||error)}
 }else{
  await saveOwnLastSeen();
  try{await texraPresenceChannel.untrack()}catch(error){console.warn('[TEXRA Presence] untrack failed:',error?.message||error)}
 }
}
function connectTexraPresence(userId){
 if(texraPresenceChannel){client.removeChannel(texraPresenceChannel);texraPresenceChannel=null}
 texraOnlineUsers.clear();
 texraPresenceChannel=client.channel('texra-global-presence');
 texraPresenceChannel
  .on('presence',{event:'sync'},refreshTexraOnlineUsers)
  .on('presence',{event:'join'},refreshTexraOnlineUsers)
  .on('presence',{event:'leave'},refreshTexraOnlineUsers)
  .subscribe(status=>{
   if(status==='SUBSCRIBED'){
    (async()=>{
     const {data,error}=await client.rpc('texra_get_own_privacy_settings');
     if(!error&&data)texraPrivacySettings={last_seen_visibility:data.last_seen_visibility||'everyone',read_receipts_enabled:data.read_receipts_enabled!==false,typing_enabled:data.typing_enabled!==false};
     if(document.visibilityState==='visible')await setOwnPresenceVisible(true);
     await saveOwnLastSeen();
     await refreshTexraOnlineUsers();
    })();
   }else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'||status==='CLOSED'){
    console.warn('[TEXRA Presence]',status);
   }
  });
 // Persist immediately; do not make last-seen writes depend on Realtime subscription success.
 saveOwnLastSeen();
 if(!lastSeenHeartbeatTimer)lastSeenHeartbeatTimer=setInterval(()=>{if(document.visibilityState==='visible'&&currentUser?.id)saveOwnLastSeen()},30000);
 if(!presenceLifecycleBound){
  presenceLifecycleBound=true;
  document.addEventListener('visibilitychange',()=>{
   const visible=document.visibilityState==='visible';
   if(visible)saveOwnLastSeen();
   setOwnPresenceVisible(visible);
  });
  window.addEventListener('focus',()=>{if(currentUser?.id)saveOwnLastSeen()});
  window.addEventListener('pageshow',()=>{if(document.visibilityState==='visible'&&currentUser?.id)saveOwnLastSeen()});
  window.addEventListener('pagehide',()=>{void stopOwnTypingBroadcast();saveOwnLastSeen();if(texraPresenceChannel)texraPresenceChannel.untrack()});
 }
}

let dashboardInitPromise=null,dashboardInitUserId=null;
let messageSending=false;
const pendingUploads=new Map();
const messageLoadInFlight=new Map();
const messageLoadAgain=new Set();
const messagePagination=new Map();
const MESSAGE_PAGE_SIZE=50;
const personalConversationInFlight=new Map();
const realtimeMessageTimers=new Map();
let realtimeRefreshTimer=null;
function scheduleRealtimeMessageLoad(cid){const old=realtimeMessageTimers.get(cid);if(old)clearTimeout(old);const timer=setTimeout(()=>{realtimeMessageTimers.delete(cid);loadMessages(cid)},220);realtimeMessageTimers.set(cid,timer)}
function scheduleRealtimeSync(){
 // Coalesce bursts of database events so a burst of messages causes one
 // conversation refresh instead of repeated full-list/database work.
 if(realtimeRefreshTimer)clearTimeout(realtimeRefreshTimer);
 realtimeRefreshTimer=setTimeout(()=>{
  realtimeRefreshTimer=null;
  if(currentUser?.id)loadConversations();
 },450);
}

function renderTypingIndicator(message=''){
 const el=$('activeTypingStatus');if(!el)return;
 el.textContent=message;el.classList.toggle('hidden',!message);
}
function clearRemoteTypingIndicator(){
 if(typingRemoteTimer){clearTimeout(typingRemoteTimer);typingRemoteTimer=null}
 renderTypingIndicator('');
}
async function stopOwnTypingBroadcast(){
 if(typingStopTimer){clearTimeout(typingStopTimer);typingStopTimer=null}
 if(!typingBroadcastActive||!activeTypingChannel||!typingChannelReady){typingBroadcastActive=false;return}
 typingBroadcastActive=false;
 try{await activeTypingChannel.send({type:'broadcast',event:'typing',payload:{sender_id:currentUser?.id,is_typing:false}})}
 catch(error){console.warn('[TEXRA Typing] stop broadcast failed:',error?.message||error)}
}
function disconnectConversationTypingRealtime(){
 void stopOwnTypingBroadcast();
 if(activeTypingChannel){client.removeChannel(activeTypingChannel);activeTypingChannel=null}
 activeTypingConversationId=null;typingChannelReady=false;typingBroadcastActive=false;
 clearRemoteTypingIndicator();
}
function connectConversationTypingRealtime(conversationId){
 if(activeTypingChannel&&activeTypingConversationId===conversationId)return;
 disconnectConversationTypingRealtime();
 if(!conversationId||!currentUser?.id)return;
 activeTypingConversationId=conversationId;
 activeTypingChannel=client.channel('texra-typing-'+conversationId,{config:{private:true}})
  .on('broadcast',{event:'typing'},message=>{
   const payload=message?.payload||{},senderId=String(payload.sender_id||''),chat=activeConversation();
   if(!chat||chat.id!==conversationId||!senderId||senderId===String(currentUser?.id||''))return;
   if(chat.type==='personal'&&senderId!==String(chat.otherUserId||''))return;
   if(payload.is_typing===true){
    renderTypingIndicator(chat.type==='personal'?'در حال تایپ…':'یکی در حال تایپ…');
    if(typingRemoteTimer)clearTimeout(typingRemoteTimer);
    typingRemoteTimer=setTimeout(clearRemoteTypingIndicator,3200);
   }else if(payload.is_typing===false)clearRemoteTypingIndicator();
  })
  .subscribe((status,error)=>{
   if(activeTypingConversationId!==conversationId)return;
   typingChannelReady=status==='SUBSCRIBED';
   if(status==='SUBSCRIBED'){console.info('[TEXRA Typing] private channel ready',conversationId);updateOwnTypingFromInput();}
   else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'||status==='CLOSED')console.warn('[TEXRA Typing]',status,error?.message||'connection issue');
  });
}
function updateOwnTypingFromInput(){
 const input=$('messageInput'),chat=activeConversation();
 if(!input||!chat||!currentUser?.id||!activeTypingChannel||activeTypingConversationId!==chat.id)return;
 if(!input.value.trim()||texraPrivacySettings.typing_enabled===false){void stopOwnTypingBroadcast();return}
 const now=Date.now();
 if(typingStopTimer)clearTimeout(typingStopTimer);
 if(!typingBroadcastActive||now-typingLastSentAt>=1200){
  if(typingChannelReady){
   typingBroadcastActive=true;typingLastSentAt=now;
   activeTypingChannel.send({type:'broadcast',event:'typing',payload:{sender_id:currentUser.id,is_typing:true}})
    .then(result=>{if(result==='error')console.warn('[TEXRA Typing] broadcast was not accepted')})
    .catch(error=>console.warn('[TEXRA Typing] broadcast failed:',error?.message||error));
  }
 }
 typingStopTimer=setTimeout(()=>{void stopOwnTypingBroadcast()},2200);
}

function scheduleTexraRealtimeRecovery(reason=''){
 if(!currentUser?.id||document.visibilityState==='hidden'||realtimeRecoveryTimer)return;
 const delay=Math.min(1000*Math.pow(2,Math.min(realtimeRecoveryAttempt,5)),30000);
 realtimeRecoveryAttempt++;
 console.warn('[TEXRA Realtime] scheduling recovery',reason||'connection issue','in',delay,'ms');
 realtimeRecoveryTimer=setTimeout(()=>{
  realtimeRecoveryTimer=null;
  const userId=currentUser?.id;if(!userId)return;
  connectTexraRealtime(userId,true);
  const chat=activeConversation();
  if(chat){connectActiveConversationRealtime(chat.id,true);void loadMessages(chat.id)}
  void loadConversations();
 },delay);
}
function recoverTexraRealtimeNow(reason='foreground'){
 if(!currentUser?.id)return;
 if(realtimeRecoveryTimer){clearTimeout(realtimeRecoveryTimer);realtimeRecoveryTimer=null}
 realtimeRecoveryAttempt=0;
 console.info('[TEXRA Realtime] restoring subscriptions:',reason);
 connectTexraRealtime(currentUser.id,true);
 const chat=activeConversation();
 if(chat){connectActiveConversationRealtime(chat.id,true);void loadMessages(chat.id)}
 void loadConversations();
}
function bindTexraRealtimeLifecycle(){
 if(realtimeLifecycleBound)return;
 realtimeLifecycleBound=true;
 document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible')recoverTexraRealtimeNow('app became visible');
 });
 window.addEventListener('online',()=>recoverTexraRealtimeNow('network online'));
}
function connectActiveConversationRealtime(conversationId,forceReconnect=false){
 if(activeMessageChannel&&activeMessageChannelConversationId===conversationId&&!forceReconnect){connectConversationTypingRealtime(conversationId);return}
 if(forceReconnect)disconnectConversationTypingRealtime();
 connectConversationTypingRealtime(conversationId);
 if(activeMessageChannel){client.removeChannel(activeMessageChannel);activeMessageChannel=null}
 activeMessageChannelConversationId=conversationId;
 if(!conversationId)return;
 const channel=client.channel('texra-chat-live-'+conversationId)
  .on('postgres_changes',{event:'*',schema:'public',table:'messages',filter:'conversation_id=eq.'+conversationId},payload=>{
   scheduleRealtimeMessageLoad(conversationId);
   scheduleRealtimeSync();
  })
  .on('postgres_changes',{event:'UPDATE',schema:'public',table:'conversation_members',filter:'conversation_id=eq.'+conversationId},payload=>{
   applyLiveReadReceipt(conversationId,payload.new);
  });
 activeMessageChannel=channel;
 channel.subscribe((status,error)=>{
  if(activeMessageChannel!==channel)return;
  if(status==='SUBSCRIBED'){
   console.info('[TEXRA Chat Realtime] connected',conversationId);
   // Reconcile any messages that may have arrived while the device was offline.
   scheduleRealtimeMessageLoad(conversationId);
  }else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'||status==='CLOSED'){
   console.warn('[TEXRA Chat Realtime]',status,error?.message||'connection issue',conversationId);
   scheduleTexraRealtimeRecovery(status);
  }
 });
}
function connectTexraRealtime(userId,forceReconnect=false){
 bindTexraRealtimeLifecycle();
 if(realtimeChannel&&!forceReconnect)return;
 if(realtimeChannel){client.removeChannel(realtimeChannel);realtimeChannel=null}
 const channel=client.channel('texra-live-'+userId)
  .on('postgres_changes',{event:'*',schema:'public',table:'messages'},payload=>{
   const conversationId=payload.new?.conversation_id||payload.old?.conversation_id;
   if(conversationId&&chats.some(chat=>chat.id===conversationId))scheduleRealtimeSync();
  })
  .on('postgres_changes',{event:'*',schema:'public',table:'conversation_members',filter:'user_id=eq.'+userId},()=>{
   scheduleRealtimeSync();
  })
  .on('postgres_changes',{event:'*',schema:'public',table:'texra_stories'},()=>{void loadTexraStories()})
  .on('postgres_changes',{event:'*',schema:'public',table:'texra_story_views'},()=>{void loadTexraStories().then(()=>{if($('texraStoryViewer')?.classList.contains('show'))void renderTexraStoryViewer()})})
  .on('postgres_changes',{event:'*',schema:'public',table:'conversations'},payload=>{
   const conversationId=payload.new?.id||payload.old?.id;
   if(conversationId&&chats.some(chat=>chat.id===conversationId))scheduleRealtimeSync();
  });
 realtimeChannel=channel;
 channel.subscribe((status,error)=>{
  if(realtimeChannel!==channel)return;
  if(status==='SUBSCRIBED'){
   console.info('[TEXRA Realtime] connected');
   scheduleRealtimeSync();
  }else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'||status==='CLOSED'){
   console.warn('[TEXRA Realtime]',status,error?.message||'connection issue');
   scheduleTexraRealtimeRecovery(status);
  }
 });
}
const faTime=v=>new Date(v).toLocaleTimeString('fa-IR',{hour:'2-digit',minute:'2-digit'});
const activeConversation=()=>activeChatId?chats.find(chat=>String(chat.id)===String(activeChatId))||null:chats[activeChat]||null;
function showLogin(message,success=false){$('loginMessage').textContent=message;$('loginMessage').className='login-message'+(success?' success':'')}
function escapeHtml(value){return String(value??'').replace(/[&<>\"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))}
function chatInitialColor(chat){
 const palette=['#35a86b','#e18a43','#8a72d6','#d76f91','#368dbb','#a18a42','#4d9b91','#ba6b58','#667fc4','#7b9b45'];
 const key=String(chat.otherUserId||chat.id||chat.name||'T');let hash=0;for(let i=0;i<key.length;i++)hash=(hash*31+key.charCodeAt(i))>>>0;return palette[hash%palette.length];
}
function fillChatAvatar(el,chat){
 el.replaceChildren();el.classList.toggle('has-photo',!!chat.avatarUrl);
 if(chat.avatarUrl){const img=document.createElement('img');img.src=chat.avatarUrl;img.alt='';img.loading='lazy';img.decoding='async';img.referrerPolicy='no-referrer';img.onerror=()=>{el.classList.remove('has-photo');el.style.setProperty('background',chatInitialColor(chat),'important');el.textContent=Array.from((chat.name||'T').trim())[0]||'T'};el.append(img);return}
 el.style.setProperty('background',chatInitialColor(chat),'important');el.textContent=Array.from((chat.name||'T').trim())[0]||'T';
}

let texraStoryGroups=[];
let texraStoryLoadedForUser=null;
let texraStorySeenIds=new Set();
let texraStoryPendingFile=null;
let texraStoryPreviewUrl=null;
let texraStoryViewerGroupIndex=0;
let texraStoryViewerStoryIndex=0;
let texraStoryRenderToken=0;
function ensureTexraStoryUI(){
 if($('texraStoryComposer'))return;
 const fileInput=document.createElement('input');
 fileInput.type='file';fileInput.id='texraStoryFileInput';fileInput.accept='image/*,video/mp4,video/webm';fileInput.hidden=true;
 document.body.append(fileInput);
 const composer=document.createElement('div');composer.id='texraStoryComposer';composer.className='texra-story-overlay';
 composer.innerHTML='<section class="texra-story-composer-card" role="dialog" aria-modal="true" aria-labelledby="texraStoryComposerTitle"><header><div><small>TEXRA STORIES</small><h2 id="texraStoryComposerTitle">انتشار استوری</h2></div><button type="button" id="texraStoryComposerClose" aria-label="بستن">×</button></header><div class="texra-story-compose-preview" id="texraStoryComposePreview"><span>پیش‌نمایش استوری</span></div><button type="button" class="texra-story-change-file" id="texraStoryChangeFile">انتخاب فایل دیگر</button><textarea id="texraStoryCaption" maxlength="300" rows="2" placeholder="یک توضیح کوتاه بنویس..."></textarea><label class="texra-story-audience-label" for="texraStoryAudience">چه کسانی استوری را ببینند؟</label><select id="texraStoryAudience"><option value="everyone">همه کاربران TEXRA</option><option value="contacts">فقط مخاطبان من</option></select><p id="texraStoryComposeStatus" role="status"></p><footer><button type="button" id="texraStoryCancel">انصراف</button><button type="button" id="texraStoryPublish">انتشار استوری</button></footer></section>';
 document.body.append(composer);
 const viewer=document.createElement('div');viewer.id='texraStoryViewer';viewer.className='texra-story-viewer';
 viewer.innerHTML='<div class="texra-story-viewer-card"><div class="texra-story-progress" id="texraStoryProgress"></div><header><div class="texra-story-owner-avatar" id="texraStoryOwnerAvatar">T</div><div class="texra-story-owner-copy"><b id="texraStoryOwnerName">کاربر TEXRA</b><small id="texraStoryCreatedAt"></small></div><button type="button" id="texraStoryViewersBtn" class="texra-story-viewer-action">بازدیدها</button><button type="button" id="texraStoryDeleteBtn" class="texra-story-viewer-action danger">حذف</button><button type="button" id="texraStoryViewerClose" class="texra-story-viewer-close" aria-label="بستن">×</button></header><div class="texra-story-stage" id="texraStoryStage"></div><p class="texra-story-caption" id="texraStoryViewerCaption"></p><div class="texra-story-nav"><button type="button" id="texraStoryPrev" aria-label="استوری قبلی">‹</button><button type="button" id="texraStoryNext" aria-label="استوری بعدی">›</button></div><section class="texra-story-viewers-panel hidden" id="texraStoryViewersPanel"><div class="texra-story-viewers-head"><b>بازدیدکنندگان</b><button type="button" id="texraStoryViewersClose">×</button></div><div id="texraStoryViewersList"></div></section></div>';
 document.body.append(viewer);
 fileInput.addEventListener('change',()=>{const file=fileInput.files?.[0];if(file)prepareTexraStoryFile(file)});
 $('texraStoryChangeFile').addEventListener('click',()=>fileInput.click());
 $('texraStoryComposerClose').addEventListener('click',closeTexraStoryComposer);
 $('texraStoryCancel').addEventListener('click',closeTexraStoryComposer);
 $('texraStoryPublish').addEventListener('click',publishTexraStory);
 composer.addEventListener('click',e=>{if(e.target===composer)closeTexraStoryComposer()});
 $('texraStoryViewerClose').addEventListener('click',closeTexraStoryViewer);
 $('texraStoryPrev').addEventListener('click',()=>moveTexraStory(-1));
 $('texraStoryNext').addEventListener('click',()=>moveTexraStory(1));
 $('texraStoryDeleteBtn').addEventListener('click',deleteCurrentTexraStory);
 $('texraStoryViewersBtn').addEventListener('click',loadTexraStoryViewers);
 $('texraStoryViewersClose').addEventListener('click',()=>$('texraStoryViewersPanel').classList.add('hidden'));
 viewer.addEventListener('click',e=>{if(e.target===viewer)closeTexraStoryViewer()});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(!$('texraStoryViewersPanel').classList.contains('hidden'))$('texraStoryViewersPanel').classList.add('hidden');else{closeTexraStoryComposer();closeTexraStoryViewer()}}});
}
function prepareTexraStoryFile(file){
 const allowed=['image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif','video/mp4','video/webm'].includes(file.type);
 if(!allowed){alert('فقط عکس یا ویدئوی MP4 و WebM قابل انتشار است.');return}
 if(file.size>15*1024*1024){alert('حجم فایل باید حداکثر ۱۵ مگابایت باشد.');return}
 texraStoryPendingFile=file;
 if(texraStoryPreviewUrl)URL.revokeObjectURL(texraStoryPreviewUrl);
 texraStoryPreviewUrl=URL.createObjectURL(file);
 const preview=$('texraStoryComposePreview');preview.replaceChildren();
 const media=document.createElement(file.type.startsWith('video/')?'video':'img');
 media.src=texraStoryPreviewUrl;
 if(media.tagName==='VIDEO'){media.controls=true;media.muted=true;media.playsInline=true}
 else media.alt='پیش‌نمایش استوری';
 preview.append(media);
 $('texraStoryCaption').value='';
 $('texraStoryComposeStatus').textContent='فایل آماده انتشار است.';
 $('texraStoryComposer').classList.add('show');
}
function openTexraStoryComposer(){if(!currentUser?.id)return;ensureTexraStoryUI();$('texraStoryFileInput').value='';$('texraStoryFileInput').click()}
function closeTexraStoryComposer(){
 const overlay=$('texraStoryComposer');if(overlay)overlay.classList.remove('show');
 if(texraStoryPreviewUrl){URL.revokeObjectURL(texraStoryPreviewUrl);texraStoryPreviewUrl=null}
 texraStoryPendingFile=null;
 const preview=$('texraStoryComposePreview');if(preview)preview.innerHTML='<span>پیش‌نمایش استوری</span>';
 if($('texraStoryFileInput'))$('texraStoryFileInput').value='';
}
async function publishTexraStory(){
 const file=texraStoryPendingFile;if(!file||!currentUser?.id)return;
 const button=$('texraStoryPublish');button.disabled=true;
 const status=$('texraStoryComposeStatus');status.textContent='در حال بارگذاری استوری…';
 const storyId=crypto.randomUUID();
 const extension=({ 'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','image/heic':'heic','image/heif':'heif','video/mp4':'mp4','video/webm':'webm' })[file.type]||'bin';
 const path=currentUser.id+'/stories/'+storyId+'.'+extension;
 const audience=$('texraStoryAudience').value==='contacts'?'contacts':'everyone';
 try{
  const {error:uploadError}=await client.storage.from('texra-private-media').upload(path,file,{cacheControl:'3600',contentType:file.type,upsert:false});
  if(uploadError)throw uploadError;
  const {error:insertError}=await client.from('texra_stories').insert({id:storyId,user_id:currentUser.id,media_path:path,media_type:file.type.startsWith('video/')?'video':'image',caption:$('texraStoryCaption').value.trim().slice(0,300),audience});
  if(insertError){await client.storage.from('texra-private-media').remove([path]);throw insertError}
  closeTexraStoryComposer();
  await loadTexraStories();
  showProfileToast('استوری با موفقیت منتشر شد ✨');
 }catch(error){console.error('[TEXRA Stories] publish failed:',error);status.textContent='انتشار انجام نشد: '+(error.message||'خطای نامشخص')}
 finally{button.disabled=false}
}
async function loadTexraStories(){
 if(!currentUser?.id)return;
 const requestedUserId=currentUser.id;
 if(texraStoryLoadedForUser!==requestedUserId){texraStoryGroups=[];texraStorySeenIds.clear();texraStoryLoadedForUser=requestedUserId;renderChatStoryStack()}
 ensureTexraStoryUI();
 const {data:rows,error}=await client.from('texra_stories').select('id,user_id,media_path,media_type,caption,audience,created_at,expires_at').gt('expires_at',new Date().toISOString()).order('created_at',{ascending:true}).limit(200);
 if(currentUser?.id!==requestedUserId)return;
 if(error){console.warn('[TEXRA Stories] load failed:',error.message);renderChatStoryStack();return}
 const allRows=(rows||[]).filter(row=>row?.id&&row?.user_id&&row?.media_path&&row?.expires_at&&new Date(row.expires_at).getTime()>Date.now()),ids=allRows.map(x=>x.id),userIds=[...new Set(allRows.map(x=>x.user_id))];
 const [{data:profiles,error:profileError},{data:views,error:viewError}]=await Promise.all([
  userIds.length?client.from('texra_profiles').select('user_id,display_name,username,avatar_url').in('user_id',userIds):Promise.resolve({data:[],error:null}),
  ids.length?client.from('texra_story_views').select('story_id,viewer_id,viewed_at').in('story_id',ids):Promise.resolve({data:[],error:null})
 ]);
 if(currentUser?.id!==requestedUserId)return;
 if(profileError)console.warn('[TEXRA Stories] profile names unavailable:',profileError.message);
 if(viewError)console.warn('[TEXRA Stories] view states unavailable:',viewError.message);
 const profileMap=new Map((profiles||[]).map(p=>[p.user_id,p]));
 texraStorySeenIds=new Set((views||[]).filter(v=>v.viewer_id===currentUser.id).map(v=>v.story_id));
 const groups=new Map();
 for(const row of allRows){
  if(!groups.has(row.user_id)){const p=profileMap.get(row.user_id)||{};groups.set(row.user_id,{user_id:row.user_id,name:p.display_name||p.username||'کاربر TEXRA',username:p.username||'',avatarUrl:p.avatar_url||null,stories:[]})}
  const group=groups.get(row.user_id);group.stories.push({...row,viewCount:(views||[]).filter(v=>v.story_id===row.id).length});
 }
 texraStoryGroups=[...groups.values()].sort((a,b)=>{if(a.user_id===currentUser.id)return -1;if(b.user_id===currentUser.id)return 1;return new Date(b.stories[b.stories.length-1].created_at)-new Date(a.stories[a.stories.length-1].created_at)});
 renderChatStoryStack();
}
function renderChatStoryStack(){
 const stack=$('chatStoryStack');if(!stack)return;stack.replaceChildren();
 const storyBar=stack.closest('.texra-stories-bar');storyBar?.classList.remove('has-stories');
 if(!currentUser?.id)return;
 const own=texraStoryGroups.find(g=>g.user_id===currentUser.id);
 const ownProfile=texraOwnProfileCache?.userId===currentUser.id?texraOwnProfileCache.profile:null;
 if(own?.stories?.length){
  const ownItem=document.createElement('div');ownItem.className='texra-story-item texra-story-own-item';
 const ownWrap=document.createElement('div');ownWrap.className='texra-story-own-wrap';
 const ownChip=document.createElement('button');ownChip.type='button';ownChip.className='chat-story-avatar texra-story-own'+(own?.stories?.length?' texra-story-unseen':' texra-story-empty');ownChip.title=own?.stories?.length?'استوری من':'افزودن استوری';ownChip.setAttribute('aria-label',own?.stories?.length?'مشاهده استوری من':'افزودن استوری');
 fillChatAvatar(ownChip,{name:ownProfile?.display_name||'من',avatarUrl:own?.avatarUrl||ownProfile?.avatar_url||null,otherUserId:currentUser.id});
 ownChip.addEventListener('click',()=>{if(own?.stories?.length)openTexraStoryGroup(currentUser.id);else openTexraStoryComposer()});
 ownWrap.append(ownChip);
 const add=document.createElement('button');add.type='button';add.className='texra-story-add';add.textContent='+';add.title='افزودن استوری';add.setAttribute('aria-label','افزودن استوری');add.addEventListener('click',openTexraStoryComposer);ownWrap.append(add);
 ownItem.append(ownWrap);
 const ownLabel=document.createElement('span');ownLabel.className='texra-story-label';ownLabel.textContent='استوری من';ownItem.append(ownLabel);stack.append(ownItem);
 }
 texraStoryGroups.filter(g=>g.user_id!==currentUser.id&&g.stories?.length).slice(0,20).forEach(group=>{
  const item=document.createElement('div');item.className='texra-story-item';
  const chip=document.createElement('button');chip.type='button';chip.className='chat-story-avatar '+(group.stories.some(story=>!texraStorySeenIds.has(story.id))?'texra-story-unseen':'texra-story-seen');
  chip.title=group.name;chip.setAttribute('aria-label','استوری '+group.name);
  fillChatAvatar(chip,{name:group.name,avatarUrl:group.avatarUrl,otherUserId:group.user_id});
  chip.addEventListener('click',()=>openTexraStoryGroup(group.user_id));
  item.append(chip);
  const label=document.createElement('span');label.className='texra-story-label';label.textContent=group.name;item.append(label);
  stack.append(item);
 });
 storyBar?.classList.toggle('has-stories',stack.childElementCount>0);
}
function openTexraStoryGroup(userId){
 const index=texraStoryGroups.findIndex(g=>g.user_id===userId);
 if(index<0)return;
 texraStoryViewerGroupIndex=index;texraStoryViewerStoryIndex=0;
 $('texraStoryViewer').classList.add('show');
 void renderTexraStoryViewer();
}
function closeTexraStoryViewer(){
 texraStoryRenderToken++;
 $('texraStoryViewer')?.classList.remove('show');
 $('texraStoryViewersPanel')?.classList.add('hidden');
 const stage=$('texraStoryStage');if(stage){stage.querySelectorAll('video').forEach(v=>v.pause());stage.replaceChildren()}
}
async function renderTexraStoryViewer(){
 const group=texraStoryGroups[texraStoryViewerGroupIndex],story=group?.stories?.[texraStoryViewerStoryIndex];if(!group||!story){closeTexraStoryViewer();return}
 const token=++texraStoryRenderToken;
 $('texraStoryOwnerName').textContent=group.name;
 $('texraStoryCreatedAt').textContent=new Date(story.created_at).toLocaleString('fa-IR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
 $('texraStoryViewerCaption').textContent=story.caption||'';
 $('texraStoryDeleteBtn').classList.toggle('hidden',group.user_id!==currentUser.id);
 $('texraStoryViewersBtn').classList.toggle('hidden',group.user_id!==currentUser.id);
 const ownerAvatar=$('texraStoryOwnerAvatar');ownerAvatar.replaceChildren();if(group.avatarUrl){const img=document.createElement('img');img.src=group.avatarUrl;img.alt='';ownerAvatar.append(img)}else ownerAvatar.textContent=Array.from(group.name||'T')[0]||'T';
 $('texraStoryProgress').innerHTML=group.stories.map((item,i)=>'<i class="'+(i<texraStoryViewerStoryIndex?'done':i===texraStoryViewerStoryIndex?'active':'')+'"></i>').join('');
 $('texraStoryViewersBtn').textContent='بازدیدها · '+(story.viewCount||0);
 $('texraStoryViewersPanel').classList.add('hidden');
 const stage=$('texraStoryStage');stage.replaceChildren();
 const loading=document.createElement('div');loading.className='texra-story-loading';loading.textContent='در حال بارگذاری…';stage.append(loading);
 const {data,error}=await client.storage.from('texra-private-media').createSignedUrl(story.media_path,3600);
 if(token!==texraStoryRenderToken)return;
 if(error||!data?.signedUrl){stage.textContent='نمایش استوری ممکن نیست.';console.warn('[TEXRA Stories] signed URL failed:',error?.message);return}
 stage.replaceChildren();
 const media=document.createElement(story.media_type==='video'?'video':'img');media.src=data.signedUrl;
 if(story.media_type==='video'){media.controls=true;media.autoplay=true;media.playsInline=true}
 else{media.alt='استوری '+group.name}
 stage.append(media);
 if(group.user_id!==currentUser.id&&!texraStorySeenIds.has(story.id)){
  const {error:viewError}=await client.from('texra_story_views').upsert({story_id:story.id,viewer_id:currentUser.id},{onConflict:'story_id,viewer_id',ignoreDuplicates:true});
  if(!viewError){texraStorySeenIds.add(story.id);renderChatStoryStack()}
 }
}
function moveTexraStory(direction){
 const group=texraStoryGroups[texraStoryViewerGroupIndex];if(!group)return;
 let next=texraStoryViewerStoryIndex+direction;
 if(next>=0&&next<group.stories.length){texraStoryViewerStoryIndex=next;void renderTexraStoryViewer();return}
 const groupIndex=texraStoryViewerGroupIndex+direction;
 if(groupIndex>=0&&groupIndex<texraStoryGroups.length){texraStoryViewerGroupIndex=groupIndex;texraStoryViewerStoryIndex=direction>0?0:texraStoryGroups[groupIndex].stories.length-1;void renderTexraStoryViewer();return}
 closeTexraStoryViewer();
}
async function loadTexraStoryViewers(){
 const group=texraStoryGroups[texraStoryViewerGroupIndex],story=group?.stories?.[texraStoryViewerStoryIndex];
 if(!story||group.user_id!==currentUser.id)return;
 const panel=$('texraStoryViewersPanel'),list=$('texraStoryViewersList');panel.classList.remove('hidden');list.textContent='در حال دریافت…';
 const {data:views,error}=await client.from('texra_story_views').select('viewer_id,viewed_at').eq('story_id',story.id).order('viewed_at',{ascending:false});
 if(error){list.textContent='فهرست بازدیدکنندگان دریافت نشد.';return}
 const ids=[...new Set((views||[]).map(v=>v.viewer_id))];
 const {data:profiles}=ids.length?await client.from('texra_profiles').select('user_id,display_name,username,avatar_url').in('user_id',ids):{data:[],error:null};
 const map=new Map((profiles||[]).map(p=>[p.user_id,p]));list.replaceChildren();
 if(!views?.length){list.textContent='هنوز بازدیدی ثبت نشده است.';return}
 views.forEach(view=>{const p=map.get(view.viewer_id)||{},row=document.createElement('div');row.className='texra-story-viewer-row';const avatar=document.createElement('span');avatar.className='texra-story-viewer-mini';if(p.avatar_url){const img=document.createElement('img');img.src=p.avatar_url;img.alt='';avatar.append(img)}else avatar.textContent=Array.from(p.display_name||p.username||'T')[0]||'T';const copy=document.createElement('span');copy.textContent=p.display_name||p.username||'کاربر TEXRA';const time=document.createElement('small');time.textContent=new Date(view.viewed_at).toLocaleTimeString('fa-IR',{hour:'2-digit',minute:'2-digit'});row.append(avatar,copy,time);list.append(row)});
}
async function deleteCurrentTexraStory(){
 const group=texraStoryGroups[texraStoryViewerGroupIndex],story=group?.stories?.[texraStoryViewerStoryIndex];
 if(!story||group.user_id!==currentUser.id||!confirm('این استوری حذف شود؟'))return;
 const {error}=await client.from('texra_stories').delete().eq('id',story.id);
 if(error){showProfileToast('حذف استوری ناموفق بود: '+error.message);return}
 const {error:storageError}=await client.storage.from('texra-private-media').remove([story.media_path]);
 if(storageError)console.warn('[TEXRA Stories] media cleanup failed:',storageError.message);
 await loadTexraStories();
 if(!texraStoryGroups.some(g=>g.user_id===currentUser.id&&g.stories.length)){closeTexraStoryViewer();return}
 const refreshed=texraStoryGroups.find(g=>g.user_id===currentUser.id);texraStoryViewerGroupIndex=texraStoryGroups.indexOf(refreshed);texraStoryViewerStoryIndex=Math.min(texraStoryViewerStoryIndex,refreshed.stories.length-1);void renderTexraStoryViewer();
}

function renderChats(){
 const query=$('searchInput').value.trim().toLowerCase();publicChannelSearchToken++;$('chatList').innerHTML='';let visibleCount=0;
 renderChatStoryStack();
 chats.forEach((chat,index)=>{const matches=(chat.name||'').toLowerCase().includes(query)||(chat.preview||'').toLowerCase().includes(query);const filter=currentFilter==='all'||(currentFilter==='unread'&&chat.unread>0)||(currentFilter==='groups'&&chat.type==='groups')||(currentFilter==='channels'&&chat.type==='channels');if(!matches||!filter)return;visibleCount++;
 const b=document.createElement('button');b.className='chat-item'+(index===activeChat?' selected':'');b.innerHTML='<div class="chat-avatar" aria-hidden="true"></div><div class="chat-info"><div class="chat-title-line"><span class="chat-name"></span><span class="chat-kind"></span></div><span class="chat-preview"></span></div><div class="chat-meta"><span class="chat-time"></span><span class="unread"></span></div>';
 fillChatAvatar(b.querySelector('.chat-avatar'),chat);b.querySelector('.chat-name').textContent=chat.name||'گفتگو';if(chat.type==='personal'&&isTexraOwnerAccount(chat.otherUserId))b.querySelector('.chat-title-line').insertBefore(createOwnerVerifiedBadge(),b.querySelector('.chat-kind'));else if((chat.type==='personal'&&chat.isVerified)||(chat.type==='channels'&&chat.isChannelVerified))b.querySelector('.chat-title-line').insertBefore(createVerifiedBadge(),b.querySelector('.chat-kind'));b.querySelector('.chat-kind').textContent=chat.type==='groups'?'گروه':chat.type==='channels'?'کانال':chat.type==='saved'?'ذخیره‌شده':'';b.querySelector('.chat-preview').textContent=chat.preview||'هنوز پیامی ارسال نشده است';b.querySelector('.chat-time').textContent=chat.time||'';const badge=b.querySelector('.unread');if(chat.unread)badge.textContent=chat.unread;else badge.remove();b.addEventListener('click',()=>openChat(chat.id));$('chatList').appendChild(b);
 });
 if(!visibleCount){const empty=document.createElement('div');empty.className='texra-empty-state';empty.innerHTML='<div class="texra-empty-orbit"><span>✦</span><b>T</b></div><strong>'+(chats.some(c=>c.type!=='personal'||c.hasMessages)?'گفتگویی پیدا نشد':'هنوز گفتگویی نداری')+'</strong><p>'+(chats.length?'عبارت جست‌وجو یا فیلتر دیگری را امتحان کن.':'برای شروع ارتباط، یک گفتگوی تازه بساز یا از بخش مخاطبین کسی را پیدا کن.')+'</p>';$('chatList').appendChild(empty);}
}
let publicChannelSearchToken=0;
async function searchTexraPublicEntities(rawQuery){
 const query=String(rawQuery||'').trim(),list=$('chatList');if(!list||query.length<2)return;
 const token=++publicChannelSearchToken,handle=query.replace(/^@/,'').toLowerCase().replace(/[^a-z0-9_]/g,'').slice(0,32);
 if(handle.length<2)return;
 const makeSection=(title)=>{const h=document.createElement('div');h.textContent=title;h.style.cssText='padding:12px 16px 6px;font-size:12px;font-weight:700;color:var(--muted,#8993a2)';list.append(h)};
 const makeState=(message)=>{const s=document.createElement('div');s.textContent=message;s.style.cssText='padding:10px 16px;font-size:13px;color:var(--muted,#8993a2)';list.append(s)};
 const makeResult=(name,kind,username,avatarUrl,avatarFallback,onClick)=>{
  const button=document.createElement('button');button.type='button';button.className='chat-item public-channel-search-result';
  button.innerHTML='<div class="chat-avatar" aria-hidden="true"></div><div class="chat-info"><div class="chat-title-line"><span class="chat-name"></span><span class="chat-kind"></span></div><span class="chat-preview"></span></div><div class="chat-meta"><span class="chat-time"></span></div>';
  const avatar=button.querySelector('.chat-avatar');
  if(avatarUrl){const img=document.createElement('img');img.src=avatarUrl;img.alt='';img.loading='lazy';img.decoding='async';img.style.cssText='width:100%;height:100%;object-fit:cover;border-radius:50%';avatar.append(img)}else avatar.textContent=avatarFallback;
  button.querySelector('.chat-name').textContent=name||'بدون نام';button.querySelector('.chat-kind').textContent=kind;
  button.querySelector('.chat-preview').textContent='@'+username;button.querySelector('.chat-time').textContent='باز کردن';
  button.addEventListener('click',onClick);list.append(button);return button;
 };
 makeSection('نتایج جست‌وجوی سراسری');
 const loading=document.createElement('div');loading.textContent='در حال جستجو...';loading.style.cssText='padding:10px 16px;font-size:13px;color:var(--muted,#8993a2)';list.append(loading);
 const [userResult,channelResult,groupResult]=await Promise.all([
  client.rpc('texra_search_users',{p_query:handle}),
  client.from('conversations').select('id,title,username,avatar_url').eq('conversation_type','channel').eq('is_public',true).ilike('username',handle).limit(8),
  client.from('conversations').select('id,title,username,avatar_url').eq('conversation_type','group').eq('is_public',true).ilike('username',handle).limit(8)
 ]);
 if(token!==publicChannelSearchToken||$('searchInput')?.value.trim()!==query)return;
 loading.remove();
 const usersError=userResult.error,channelsError=channelResult.error,groupsError=groupResult.error;
 const users=(userResult.data||[]).filter(u=>String(u.username||'').toLowerCase()===handle);
 const matchedUserIds=users.map(u=>u.user_id);
 const {data:verifiedSearchUsers}=matchedUserIds.length
  ?await client.from('texra_admin_verified_users').select('user_id').in('user_id',matchedUserIds)
  :{data:[]};
 const verifiedSearchUserIds=new Set((verifiedSearchUsers||[]).map(x=>x.user_id));

 const channels=(channelResult.data||[]).filter(c=>String(c.username||'').toLowerCase()===handle);
 const channelIds=channels.map(c=>c.id);
 const {data:verifiedRows}=channelIds.length?await client.from('texra_admin_verified_channels').select('conversation_id').in('conversation_id',channelIds):{data:[]};
 const verifiedIds=new Set((verifiedRows||[]).map(x=>x.conversation_id));
 const groups=(groupResult.data||[]).filter(g=>String(g.username||'').toLowerCase()===handle);
 let count=0;
 if(users.length){
  makeSection('کاربران');
  users.forEach(user=>{
   user.is_verified=isTexraVerifiedUser(user.user_id)||verifiedSearchUserIds.has(user.user_id);
   const userButton=makeResult(user.display_name||user.username||'کاربر TEXRA','کاربر',user.username,user.avatar_url,'👤',()=>startConversation(user.user_id,user));
   if(user.is_verified)userButton.querySelector('.chat-name')?.after(createVerifiedBadge());
   count++;
  });
 }
 if(channels.length){
  makeSection('کانال‌های عمومی');
  channels.forEach(channel=>{
   const resultButton=makeResult(channel.title||'کانال بدون نام','کانال',channel.username,channel.avatar_url,'📢',async event=>{
    const button=event.currentTarget;if(button.disabled)return;button.disabled=true;
    try{
     let index=chats.findIndex(c=>c.id===channel.id);
     if(index<0){
      publicChannelProfilePreviousIndex=activeChat;publicChannelProfilePreviousId=activeConversation()?.id||null;publicChannelProfileTempId=channel.id;
      chats.push({id:channel.id,name:channel.title||'کانال بدون نام',avatar:'📢',avatarUrl:channel.avatar_url||null,preview:'کانال عمومی',time:'',unread:0,type:'channels',messages:[],polls:[],messagesLoaded:false,isPublicProfilePreview:true});
      index=chats.length-1;
     }else{publicChannelProfilePreviousIndex=activeChat;publicChannelProfilePreviousId=activeConversation()?.id||null;publicChannelProfileTempId=null}
     activeChat=index;activeChatId=chats[index]?.id||null;await openConversationInfo();
    }catch(err){alert('باز کردن پروفایل کانال ناموفق بود: '+(err?.message||'خطای نامشخص'))}
    finally{button.disabled=false}
   });
   if(verifiedIds.has(channel.id)){const badge=createVerifiedBadge();resultButton.querySelector('.chat-name')?.after(badge)}
   count++;
  });
 }
 if(groups.length){
  makeSection('گروه‌های عمومی');
  groups.forEach(group=>{
   makeResult(group.title||'گروه بدون نام','گروه',group.username,group.avatar_url,'👥',async event=>{
    const button=event.currentTarget;if(button.disabled)return;button.disabled=true;
    try{
     const {error}=await client.rpc('texra_join_public_group',{p_conversation_id:group.id});
     if(error)throw error;
     await loadConversations();
     const index=chats.findIndex(c=>c.id===group.id);
     if(index<0)throw new Error('گروه به فهرست گفتگوها اضافه نشد.');
     openChat(index);
     if(!chats[index].messagesLoaded)await loadMessages(chats[index].id);
    }catch(err){alert('باز کردن گروه ناموفق بود: '+(err?.message||'خطای نامشخص'))}
    finally{button.disabled=false}
   });
   count++;
  });
 }
 if(!count){
  if(usersError&&channelsError&&groupsError)makeState('جستجو با خطا روبه‌رو شد: '+(usersError.message||channelsError.message||groupsError.message));
  else makeState('کاربر، گروه یا کانال عمومی‌ای با آیدی @'+handle+' پیدا نشد.');
 }
}
function syncBlockedComposer(chat){
 const form=$('messageForm'),notice=$('blockedComposerNotice');
 if(!form||!notice)return;
 const isBlocked=!!(chat?.type==='personal'&&chat.otherUserId&&blockedUserIds.has(String(chat.otherUserId)));
 [...form.children].forEach(child=>{if(child!==notice)child.hidden=isBlocked});
 notice.hidden=!isBlocked;
 if(isBlocked){notice.querySelector('button')?.removeAttribute('disabled')}
}
function renderMessages(){
 const chat=activeConversation(),area=$('messages');
 syncBlockedComposer(chat);
 const uploadState=[...pendingUploads.values()].filter(u=>u.conversationId===chat?.id&&!u.cancelled).map(u=>[u.id,u.progress,u.isVoice,u.file?.name||'']);
 const signature=chat?JSON.stringify([blockedUserIds.has(String(chat.otherUserId||'')),chat.isChannelVerified===true,chat.isVerified===true,
  (chat.messages||[]).map(m=>[m.id,m.body,m.created_at,m.media_url,m.message_type,m.edited_at,m.forwarded_from,m.hidden_at,m.deleted_for_all_at,m.pinned_at,m.user_pinned_at,m.reactions,m.read,m.viewCount]),
  chat.polls||[],uploadState
 ]):'no-active-chat';
 if(chat&&lastRenderedConversationId===chat.id&&lastRenderedMessagesSignature===signature&&!messageToAnimateId){renderActiveChatStatus(chat);return}
 lastRenderedConversationId=chat?.id||null;lastRenderedMessagesSignature=signature;
 const keepAtBottom=area.scrollHeight-area.scrollTop-area.clientHeight<110;
 const previousScrollTop=area.scrollTop;
 const areaRect=area.getBoundingClientRect();
 const anchor=[...area.querySelectorAll('.bubble[data-message-id]')].find(el=>{
  const rect=el.getBoundingClientRect();return rect.bottom>areaRect.top+2;
 });
 const anchorOffset=anchor?anchor.getBoundingClientRect().top-areaRect.top:0;
 const reusableBubbles=new Map([...area.querySelectorAll('.bubble[data-message-id]')].map(el=>[String(el.dataset.messageId),el]));
 const orderedMessageBubbles=[];
 area.querySelectorAll('.poll-card,.texra-upload-bubble').forEach(el=>el.remove());
 if(!chat){lastRenderedConversationId=null;lastRenderedMessagesSignature='no-active-chat';area.replaceChildren();$('activeName').textContent='گفتگوهای TEXRA';$('activeVerified')?.classList.add('hidden');$('activeAvatar').textContent='T';$('activeStatus').textContent='برای شروع، مخاطبی پیدا کن';return}
 $('activeName').textContent=chat.name;const activeBadge=$('activeVerified');const isOwnerChat=chat.type==='personal'&&isTexraOwnerAccount(chat.otherUserId);activeBadge?.classList.toggle('hidden',!((chat.type==='personal'&&chat.isVerified)||(chat.type==='channels'&&chat.isChannelVerified)));if(activeBadge){activeBadge.classList.toggle('texra-owner-verified-badge',isOwnerChat);activeBadge.innerHTML=isOwnerChat?ownerBadgeSvg():'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.2 12.4l3.1 3.1 6.7-7"/></svg>';}fillChatAvatar($('activeAvatar'),chat);renderActiveChatStatus(chat);
 /* Keep a single LTR grid so outgoing bubbles stay physically right and incoming bubbles left. */
 /* Use a vertical flex stack for message bubbles on every device. */
 area.style.setProperty('display','flex','important');
 area.style.setProperty('flex-direction','column','important');
 area.style.setProperty('align-items','stretch','important');
 area.style.setProperty('direction','ltr','important');
 area.style.setProperty('gap','12px','important');
 chat.messages.forEach((m,i)=>{
  if(m.hidden_at||m.deleted_for_all_at)return;
  const renderKey=JSON.stringify([m.body,m.created_at,m.media_url,m.message_type,m.edited_at,m.forwarded_from,m.hidden_at,m.deleted_for_all_at,m.pinned_at,m.user_pinned_at,m.reactions,m.read,m.viewCount]);
  const reusable=reusableBubbles.get(String(m.id));
  if(reusable&&reusable.dataset.renderKey===renderKey){orderedMessageBubbles.push(reusable);return}
  const b=document.createElement('div');b.className='bubble '+(m.mine?'outgoing':'incoming');
  /* Own (green) messages on the physical right; received (white) messages on the physical left. */
  b.style.setProperty('align-self',m.mine?'flex-end':'flex-start','important');
  b.style.setProperty('justify-self','auto','important');
  b.style.setProperty('margin-left',m.mine?'auto':'0','important');
  b.style.setProperty('margin-right',m.mine?'0':'auto','important');
  b.style.setProperty('width','fit-content','important');
  b.style.setProperty('max-width','min(82%,420px)','important');
  b.dataset.messageId=m.id;
  const c=document.createElement('div');
  if(m.media_url){
   if((m.message_type||'').startsWith('image')){const img=document.createElement('img');img.src=m.media_url;img.alt=m.media_name||'تصویر';img.loading='lazy';img.style.cssText='max-width:min(260px,65vw);max-height:320px;border-radius:12px;display:block';c.append(img)}
   else if(m.message_type==='video'){const video=document.createElement('video');video.src=m.media_url;video.controls=true;video.playsInline=true;video.style.cssText='max-width:min(280px,70vw);max-height:320px;border-radius:12px';c.append(video)}
   else if(m.message_type==='audio'){
    const player=document.createElement('div');player.className='texra-audio-player';
    const isTimedVoice=!!m.voice_once||m.voice_expiry_seconds!=null;
    const audio=document.createElement('audio');if(!isTimedVoice)audio.src=m.media_url;audio.preload='metadata';audio.setAttribute('aria-label','پیام صوتی');
    let oneTimeVoice=false,oneTimeStarted=false,voiceExpiryTimer=null,voiceFinishStarted=false;
    const play=document.createElement('button');play.type='button';play.className='texra-audio-play';play.textContent='▶';play.setAttribute('aria-label','پخش پیام صوتی');
    const finishLimitedVoice=async()=>{
     if(voiceFinishStarted)return;voiceFinishStarted=true;
     if(voiceExpiryTimer)clearTimeout(voiceExpiryTimer);
     audio.pause();audio.removeAttribute('src');audio.load();
     play.disabled=true;play.textContent='✓';play.setAttribute('aria-label','این ویس حذف شده است');
     const {error:finishError}=await client.functions.invoke('texra-voice-play',{body:{message_id:m.id,action:'finish'}});
     if(finishError)console.warn('Voice cleanup failed:',finishError.message);
     await loadMessages(chat.id);
    };
    const track=document.createElement('div');track.className='texra-audio-track';
    const wave=document.createElement('div');wave.className='texra-audio-wave';wave.setAttribute('aria-hidden','true');
    for(let n=0;n<28;n++){const bar=document.createElement('i');bar.style.setProperty('--bar-height',(18+((n*17)%24))+'px');wave.append(bar)}
    const progress=document.createElement('input');progress.type='range';progress.min='0';progress.max='1000';progress.value='0';progress.className='texra-audio-progress';progress.setAttribute('aria-label','موقعیت پخش');
    const meta=document.createElement('div');meta.className='texra-audio-meta';
    const elapsed=document.createElement('span');elapsed.textContent='00:00';
    const duration=document.createElement('span');duration.textContent='--:--';meta.append(elapsed,duration);
    track.append(wave,progress,meta);player.append(play,track,audio);c.append(player);
    const clock=value=>{if(!Number.isFinite(value))return '--:--';const sec=Math.max(0,Math.floor(value));return String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0')};
    const sync=()=>{const total=audio.duration||0;elapsed.textContent=clock(audio.currentTime);duration.textContent=clock(total);progress.value=total?String(Math.round(audio.currentTime/total*1000)):'0';wave.style.setProperty('--audio-progress',(total?audio.currentTime/total:0)*100+'%')};
    play.addEventListener('click',async e=>{e.stopPropagation();if(audio.paused){try{
     if(isTimedVoice&&!audio.src){
      play.disabled=true;
      const {data,error}=await client.functions.invoke('texra-voice-play',{body:{message_id:m.id}});
      const failure=String(data?.error||error?.message||'');
      if(error||!data?.url){
       if(/VOICE_ALREADY_PLAYED|VOICE_EXPIRED/.test(failure))await loadMessages(chat.id);
       throw new Error(/VOICE_ALREADY_PLAYED/.test(failure)?'این ویس قبلاً پخش شده و حذف شده است.':/VOICE_EXPIRED/.test(failure)?'زمان پخش این ویس تمام شده است.':failure||'این ویس در دسترس نیست.');
      }
      oneTimeVoice=!!data.voice_once;
      oneTimeStarted=oneTimeVoice;
      if(oneTimeVoice){progress.disabled=true;progress.setAttribute('aria-label','موقعیت پخش در ویس یک‌بارمصرف قفل است');play.title='این ویس فقط یک بار پخش می‌شود';}
      audio.src=data.url;audio.preload='auto';
      if(data.expires_at){
       const remaining=new Date(data.expires_at).getTime()-Date.now();
       if(remaining<=0){await finishLimitedVoice();throw new Error('زمان پخش این ویس تمام شده است.')}
       voiceExpiryTimer=setTimeout(()=>finishLimitedVoice(),remaining+700);
      }
     }
     await audio.play();play.textContent='Ⅱ';play.setAttribute('aria-label','توقف پخش')
    }catch(err){if(!voiceFinishStarted){alert(err.message||'پخش ویس ممکن نشد.');play.textContent='▶'}}finally{play.disabled=voiceFinishStarted}}else{if(oneTimeVoice&&oneTimeStarted)return;audio.pause();play.textContent='▶';play.setAttribute('aria-label','پخش پیام صوتی')}});
    progress.addEventListener('click',e=>e.stopPropagation());
    progress.addEventListener('input',e=>{e.stopPropagation();if(!oneTimeVoice&&audio.duration)audio.currentTime=(Number(progress.value)/1000)*audio.duration});
    audio.addEventListener('loadedmetadata',sync);audio.addEventListener('timeupdate',sync);
    audio.addEventListener('play',()=>{play.textContent='Ⅱ';play.setAttribute('aria-label','توقف پخش');player.classList.add('is-playing')});
    audio.addEventListener('pause',()=>{play.textContent='▶';play.setAttribute('aria-label','پخش پیام صوتی');player.classList.remove('is-playing')});
    audio.addEventListener('ended',()=>{if(oneTimeVoice){finishLimitedVoice();return}play.textContent='▶';audio.currentTime=0;sync()});
    player.addEventListener('click',e=>e.stopPropagation());
   }
   else{const link=document.createElement('a');link.href=m.media_url;link.target='_blank';link.rel='noopener';link.textContent='📎 '+(m.media_name||'دریافت فایل');link.style.cssText='color:inherit;text-decoration:underline';c.append(link)}
  }else c.textContent=m.body;
  const t=document.createElement('time');t.textContent=faTime(m.created_at);if(chat.type==='channels'){const views=document.createElement('span');views.className='channel-message-views';views.textContent='  👁 '+Number(m.viewCount||0).toLocaleString('fa-IR');views.setAttribute('aria-label',Number(m.viewCount||0).toLocaleString('fa-IR')+' بازدید');t.append(views)}else if(m.mine){const ticks=document.createElement('span');ticks.className='message-read-ticks'+(m.read?' is-read':'');ticks.textContent=m.read?'  ✓✓':'  ✓';ticks.setAttribute('aria-label',m.read?'خوانده‌شده':'ارسال‌شده');t.append(ticks)}b.append(c,t);
  if(m.edited_at||m.forwarded_from){const f=document.createElement('div');f.className='message-flags';f.textContent=[m.edited_at?'ویرایش‌شده':'',m.forwarded_from?'فورواردشده':''].filter(Boolean).join(' · ');b.append(f)}
  if(m.reply_to){const r=chat.messages.find(x=>x.id===m.reply_to);if(r){const el=document.createElement('div');el.textContent='↩ '+r.body;el.style.cssText='padding:4px 7px;margin-bottom:5px;border-right:2px solid #63d9ff;color:#b8dcf5;font-size:10px;background:#061b35aa;border-radius:5px';b.insertBefore(el,c)}}
  if(m.pinned_at||m.user_pinned_at){const f=document.createElement('div');f.className='message-flags';f.textContent='📌 سنجاق‌شده';b.append(f)}
  if(m.reactions?.length){const r=document.createElement('div');r.className='message-reactions';r.textContent=m.reactions.map(x=>x.reaction+' '+x.count).join('　');b.append(r)}
  b.dataset.renderKey=renderKey;
  b.addEventListener('click',()=>{
   const currentChat=activeConversation();
   const currentIndex=currentChat?.messages?.findIndex(x=>String(x.id)===String(m.id))??-1;
   if(currentIndex>=0)openMessageActions(currentIndex,b);
  });
  orderedMessageBubbles.push(b);
 });
 const wantedMessages=new Set(orderedMessageBubbles);
 for(const oldBubble of reusableBubbles.values())if(!wantedMessages.has(oldBubble))oldBubble.remove();
 orderedMessageBubbles.forEach((bubble,index)=>{
  /* A reused bubble may carry a stale hidden attribute or display:none from an earlier render. */
  bubble.hidden=false;
  bubble.removeAttribute('hidden');
  bubble.style.setProperty('display','block','important');
  bubble.style.setProperty('visibility','visible','important');
  bubble.style.setProperty('opacity','1','important');
  const current=area.children[index]||null;
  if(current!==bubble)area.insertBefore(bubble,current);
 });
 messageToAnimateId=null;
 (chat.polls||[]).forEach(p=>{
  const card=document.createElement('div');card.className='bubble poll-card';
  const title=document.createElement('strong');title.textContent='📊 '+p.question;card.append(title);
  (p.options||[]).forEach((option,index)=>{
   const count=(p.votes||[]).filter(v=>v.option_index===index).length;
   const mine=(p.votes||[]).some(v=>v.user_id===currentUser.id&&v.option_index===index);
   const btn=document.createElement('button');btn.className='poll-option'+(mine?' selected':'');btn.textContent=option+' · '+count;
   btn.addEventListener('click',async e=>{
    e.stopPropagation();
    if(!p.multiple_choice)await client.from('texra_poll_votes').delete().eq('poll_id',p.id).eq('user_id',currentUser.id);
    if(mine)await client.from('texra_poll_votes').delete().eq('poll_id',p.id).eq('user_id',currentUser.id).eq('option_index',index);
    else {const {error}=await client.from('texra_poll_votes').insert({poll_id:p.id,user_id:currentUser.id,option_index:index});if(error){alert('ثبت رأی انجام نشد: '+error.message);return}}
    await loadMessages(chat.id);
   });card.append(btn);
  });
  area.append(card);
 });
 pendingUploads.forEach(upload=>{
  if(upload.conversationId!==chat.id||upload.cancelled)return;
  const bubble=document.createElement('div');bubble.className='bubble outgoing texra-upload-bubble';bubble.style.setProperty('justify-self','end','important');bubble.dataset.uploadId=upload.id;
  const card=document.createElement('div');card.className='texra-upload-card';
  const icon=document.createElement('span');icon.className='texra-upload-icon';icon.textContent=upload.isVoice?'🎙️':'📎';
  const details=document.createElement('div');details.className='texra-upload-details';
  const name=document.createElement('strong');name.textContent=upload.isVoice?'پیام صوتی':(upload.file.name||'در حال ارسال فایل');
  const status=document.createElement('span');status.className='texra-upload-status';status.textContent=upload.progress>=100?'در حال ثبت پیام...':('در حال بارگذاری '+upload.progress+'٪');
  const track=document.createElement('div');track.className='texra-upload-track';const fill=document.createElement('i');fill.style.width=upload.progress+'%';track.append(fill);
  details.append(name,status,track);
  const cancel=document.createElement('button');cancel.type='button';cancel.className='texra-upload-cancel';cancel.setAttribute('aria-label','لغو بارگذاری');cancel.textContent='×';
  cancel.addEventListener('click',event=>{event.stopPropagation();cancelPendingUpload(upload.id)});
  card.append(icon,details,cancel);bubble.append(card);area.append(bubble);
 });
 requestAnimationFrame(()=>{
  if(keepAtBottom)area.scrollTop=area.scrollHeight;
  else if(anchor?.isConnected)area.scrollTop+=anchor.getBoundingClientRect().top-area.getBoundingClientRect().top-anchorOffset;
  else area.scrollTop=previousScrollTop;
  document.getElementById('texraMessageLayoutProbe')?.remove();
 });
}
function openMessageActions(index,bubble){
 selectedMessageIndex=index;
 const msg=chats[activeChat].messages[index];
 $('messageActionTitle').textContent=(msg.mine?'پیام شما: ':'پیام: ')+msg.body;
 $('messageActionGrid').querySelector('[data-action="edit"]').style.display=msg.mine?'flex':'none';
  const saveAction=$('messageActionGrid').querySelector('[data-action="save"]');if(saveAction)saveAction.style.display=activeConversation()?.type==='saved'?'none':'flex';
 bubble.classList.add('selected-message');
 $('messageActionOverlay').classList.add('show');applyBottomNavVisibility();
}
function closeMessageActions(){
 $('messageActionOverlay').classList.remove('show');applyBottomNavVisibility();
 document.querySelectorAll('.bubble.selected-message').forEach(el=>el.classList.remove('selected-message'));
}
function openMessageDialog({title,text,optionText='برای هر دو نفر',showOption=true,checked=false,onConfirm}){
 pendingMessageOperation=onConfirm;
 $('messageDialogTitle').textContent=title;
 $('messageDialogText').textContent=text;
 $('messageDialogOptionText').textContent=optionText;
 $('messageDialogOptionWrap').style.display=showOption?'flex':'none';
 $('messageDialogOption').checked=checked;
 $('messageDialog').classList.add('show');applyBottomNavVisibility();
}
function closeMessageDialog(){$('messageDialog').classList.remove('show');pendingMessageOperation=null;applyBottomNavVisibility()}
async function copyMessage(text){
 try{await navigator.clipboard.writeText(text);alert('متن پیام کپی شد.')}
 catch(e){const field=document.createElement('textarea');field.value=text;document.body.appendChild(field);field.select();try{document.execCommand('copy');alert('متن پیام کپی شد.')}catch(err){alert('کپی خودکار در این مرورگر در دسترس نیست.')}field.remove()}
}
async function handleMessageAction(action){const chat=activeConversation(),m=chat?.messages[selectedMessageIndex];if(!m)return;closeMessageActions();
 if(action==='copy'){copyMessage(m.body);return}if(action==='react'){const emoji=prompt('ایموجی واکنش را وارد کن:','❤️');if(!emoji?.trim())return;const {error}=await client.from('texra_message_reactions').upsert({message_id:m.id,user_id:currentUser.id,reaction:emoji.trim()},{onConflict:'message_id,user_id,reaction'});if(error)alert('ثبت واکنش انجام نشد: '+error.message);await loadMessages(chat.id);return}if(action==='save'){
   if(chat.type==='saved')return;
   if(m.voice_once||m.voice_expiry_seconds!=null){alert('پیام صوتی زمان‌دار قابل ذخیره‌سازی نیست.');return}
   try{
    const {data:savedConversationId,error:openError}=await client.rpc('texra_open_saved_conversation');
    if(openError)throw openError;
    const {data:existing,error:existingError}=await client.from('messages').select('id').eq('conversation_id',savedConversationId).eq('forwarded_from',m.id).maybeSingle();
    if(existingError)throw existingError;
    if(existing){alert('این پیام قبلاً در پیام‌های ذخیره‌شده قرار گرفته است.');return}
    const savedMessage={conversation_id:savedConversationId,sender_id:currentUser.id,body:m.body,forwarded_from:m.id,message_type:m.message_type||'text'};
    ['media_url','media_name','media_mime_type','media_size'].forEach(key=>{if(m[key]!=null)savedMessage[key]=m[key]});
    const {error:copyError}=await client.from('messages').insert(savedMessage);
    if(copyError)throw copyError;
    const {error:legacyError}=await client.from('texra_saved_messages').upsert({user_id:currentUser.id,message_id:m.id,conversation_id:chat.id,sender_id:m.sender_id,body:m.body},{onConflict:'user_id,message_id'});
    if(legacyError)console.warn('Legacy saved-message index was not updated:',legacyError.message);
    const savedChat=chats.find(item=>String(item.id)===String(savedConversationId));
    if(savedChat){savedChat.hasMessages=true;savedChat.preview=m.body||'پیام ذخیره‌شده';savedChat.time=faTime(new Date().toISOString())}
    renderChats();
    alert('پیام به گفتگوی پیام‌های ذخیره‌شده اضافه شد.');
   }catch(error){alert('ذخیره پیام انجام نشد: '+(error?.message||'خطای نامشخص'))}
   return
  }if(action==='reply'){replyTarget=m;$('replyPreviewText').textContent=m.body;$('replyPreview').classList.add('show');$('messageInput').focus();return}
 if(action==='edit'){if(!m.mine)return;const v=prompt('متن جدید پیام را وارد کن:',m.body);if(v===null||!v.trim())return;const {error}=await client.rpc('texra_edit_message',{p_message_id:m.id,p_new_body:v.trim()});if(error)alert('خطا در ویرایش: '+error.message);await loadMessages(chat.id);return}
 if(action==='forward'){const opts=chats.map((c,i)=>i===activeChat?null:`${i}: ${c.name}`).filter(Boolean).join('\n');const n=prompt('شماره گفتگوی مقصد را وارد کن:\n'+opts);if(n===null)return;const i=Number(n);if(!Number.isInteger(i)||!chats[i]||i===activeChat)return alert('شماره گفتگو معتبر نیست.');const {error}=await client.from('messages').insert({conversation_id:chats[i].id,sender_id:currentUser.id,body:m.body,forwarded_from:m.id});if(error)alert('خطا در فوروارد: '+error.message);else await loadMessages(chats[i].id);return}
 if(action==='delete'){openMessageDialog({title:'حذف پیام',text:'پیام از این گفتگو حذف شود؟ با فعال کردن گزینه، برای همه حذف می‌شود.',optionText:'حذف برای هر دو نفر',onConfirm:async both=>{const {error}=await client.rpc('texra_delete_message',{p_message_id:m.id,p_for_everyone:both});if(error)alert('خطا در حذف: '+error.message);await loadMessages(chat.id)}});return}
 if(action==='pin'){openMessageDialog({title:'سنجاق پیام',text:'این پیام سنجاق شود؟',optionText:'سنجاق برای هر دو نفر',onConfirm:async both=>{const {error}=await client.rpc('texra_pin_message',{p_message_id:m.id,p_for_everyone:both,p_pinned:!(both?m.pinned_at:m.user_pinned_at)});if(error)alert('خطا در سنجاق: '+error.message);await loadMessages(chat.id)}})}
}
async function loadMessages(cid){
 const running=messageLoadInFlight.get(cid);
 if(running){messageLoadAgain.add(cid);return running}
 const task=(async()=>{
  do{
   messageLoadAgain.delete(cid);
   try{await loadMessagesNow(cid)}catch(error){
    console.error('[TEXRA message loader crashed]',{conversationId:cid,error:error?.stack||error?.message||String(error)});
    if(activeConversation()?.id===cid)alert('گزارش تشخیصی TEXRA: بارگذاری پیام‌ها در کد متوقف شد.\n\n'+(error?.message||String(error))+'\n\nجزئیات بیشتر در گزارش خطا ثبت شد.');
    return;
   }
  }while(messageLoadAgain.has(cid));
 })();
 messageLoadInFlight.set(cid,task);
 try{return await task}
 finally{
  if(messageLoadInFlight.get(cid)===task)messageLoadInFlight.delete(cid);
  if(messageLoadAgain.has(cid)){messageLoadAgain.delete(cid);void loadMessages(cid)}
 }
}
async function loadMessagesNow(cid){
 // Load the newest page first; older history is fetched on demand while scrolling up.
 const {data,error}=await client.from('messages').select('*').eq('conversation_id',cid).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(MESSAGE_PAGE_SIZE);
 if(error){alert('خطا در دریافت پیام‌ها: '+error.message);return}
 const rows=[...(data||[])].reverse();
 const previousPagination=messagePagination.get(cid);
 if(rows.length&&!previousPagination){const oldest=rows[0];messagePagination.set(cid,{oldestCreatedAt:oldest.created_at,oldestId:oldest.id,hasMore:rows.length===MESSAGE_PAGE_SIZE,loading:false})}
 else if(!previousPagination)messagePagination.set(cid,{oldestCreatedAt:null,oldestId:null,hasMore:false,loading:false});
 // Keep the existing chat visible if a refresh briefly returns an empty result.
 // A transient empty response must not erase a conversation already on screen.
 const existingChat=chats.find(x=>x.id===cid);
 if(rows.length===0&&existingChat?.messages?.some(m=>!m.hidden_at&&!m.deleted_for_all_at)){
  console.warn('[TEXRA] Server returned no rows; preserving cached messages and forcing a visible render.',cid);
  if(activeConversation()?.id===cid){
   lastRenderedConversationId=null;
   lastRenderedMessagesSignature=null;
   renderMessages();
   const diagnostic={conversationId:cid,serverRows:0,cachedMessages:existingChat.messages.length,renderedBubbles:$('messages')?.querySelectorAll('.bubble[data-message-id]').length??0,activeConversation:true};
   console.info('[TEXRA empty-refresh diagnostic]',diagnostic);
   alert('گزارش تشخیصی TEXRA\\n\\nسرور پیام برنگرداند: ۰\\nپیام ذخیره‌شده در حافظه: '+diagnostic.cachedMessages+'\\nحباب قابل مشاهده در صفحه: '+diagnostic.renderedBubbles+'\\n\\nاین گزارش را برای بررسی بفرست.');
  }
  return;
 }
 if(rows.length===0&&existingChat?.hasMessages){
  const [{data:authResult},{data:membership,error:membershipError}]=await Promise.all([
   client.auth.getUser(),
   client.from('conversation_members').select('user_id').eq('conversation_id',cid).eq('user_id',currentUser.id).maybeSingle()
  ]);
  existingChat.messagesLoaded=false;
  console.error('[TEXRA] Conversation has message history but RLS returned zero rows.',{
   conversationId:cid,authUserId:authResult?.user?.id,currentUserId:currentUser?.id,
   isMember:!!membership,membershipError:membershipError?.message
  });
  const detail=membershipError
   ?'بررسی عضویت هم با خطا روبه‌رو شد: '+membershipError.message
   :!membership
    ?'حساب فعلی در فهرست اعضای این گفتگو پیدا نشد.'
    :'حساب عضو گفتگو است، اما مجوز خواندن پیام‌ها یا سیاست امنیتی دیتابیس مانع دریافت آن‌ها شده است.';
  alert('پیام‌ها حذف نشده‌اند؛ اما سرور برای این حساب هیچ پیامی برنگرداند.\n\n'+detail+'\n\nبرای بررسی دقیق‌تر، دوباره وارد گفتگو شو و گزارش این خطا را بفرست.');
  return;
 }
 const privatePaths=[...new Set(rows.filter(m=>m.media_url&&!m.voice_once&&m.voice_expiry_seconds==null&&!m.media_url.startsWith('http://')&&!m.media_url.startsWith('https://')).map(m=>m.media_url))];
 const signedMedia=new Map();
 if(privatePaths.length){
  const {data:signedRows,error:signedError}=await client.storage.from('texra-private-media').createSignedUrls(privatePaths,3600);
  if(signedError)console.warn('Private media signing failed:',signedError.message);
  for(const item of signedRows||[])if(item.path&&item.signedUrl)signedMedia.set(item.path,item.signedUrl);
 }
 const visibleRows=rows.map(m=>({...m,media_url:signedMedia.get(m.media_url)||(privatePaths.includes(m.media_url)?null:m.media_url)}));
 const ids=rows.map(m=>m.id);
 const activeChatForReceipts=chats.find(x=>x.id===cid);
 const [{data:states},{data:reactionRows},{data:pollRows},{data:channelReaderRows,error:channelReaderError}]=await Promise.all([
  (ids.length?client.from('message_user_state').select('message_id,hidden_at,pinned_at').eq('user_id',currentUser.id).in('message_id',ids):Promise.resolve({data:[]})),
  ids.length?client.from('texra_message_reactions').select('message_id,reaction,user_id').in('message_id',ids):Promise.resolve({data:[]}),
  client.from('texra_polls').select('*').eq('conversation_id',cid).order('created_at',{ascending:true}),
  activeChatForReceipts?.type==='channels'?client.from('conversation_members').select('user_id,last_read_at').eq('conversation_id',cid):Promise.resolve({data:[],error:null})
 ]);
 if(channelReaderError)console.warn('[TEXRA channel] view count lookup failed:',channelReaderError.message);
 const channelReaders=(channelReaderRows||[]).filter(x=>x.last_read_at);
 const sm=new Map((states||[]).map(x=>[x.message_id,x]));
 let otherLastReadAt=null;
 if(activeChatForReceipts?.type==='personal'&&activeChatForReceipts.otherUserId){
  const [{data:otherMember,error:readStateError},{data:otherReadReceiptsEnabled,error:privacyReadError}]=await Promise.all([
   client.from('conversation_members').select('last_read_at').eq('conversation_id',cid).eq('user_id',activeChatForReceipts.otherUserId).maybeSingle(),
   client.rpc('texra_get_chat_read_receipts_enabled',{p_conversation_id:cid})
  ]);
  if(readStateError)console.warn('Message read status unavailable:',readStateError.message);
  if(privacyReadError)console.warn('Read receipt privacy unavailable:',privacyReadError.message);
  activeChatForReceipts.otherReadReceiptsEnabled=texraPrivacySettings.read_receipts_enabled!==false&&!privacyReadError&&otherReadReceiptsEnabled===true;
  if(!readStateError&&activeChatForReceipts.otherReadReceiptsEnabled)otherLastReadAt=otherMember?.last_read_at||null;
 }
 const reactionMap=new Map();for(const r of reactionRows||[]){if(!reactionMap.has(r.message_id))reactionMap.set(r.message_id,[]);const arr=reactionMap.get(r.message_id);let found=arr.find(x=>x.reaction===r.reaction);if(found)found.count++;else arr.push({reaction:r.reaction,count:1})}
 const votesByPoll={};if(pollRows?.length){const {data:votes}=await client.from('texra_poll_votes').select('poll_id,user_id,option_index').in('poll_id',pollRows.map(p=>p.id));for(const v of votes||[]){(votesByPoll[v.poll_id]??=[]).push(v)}}
 const c=chats.find(x=>x.id===cid);if(!c)return;
 const firstPageLoad=!c.messagesLoaded;
 const mergedById=new Map((c.messages||[]).map(m=>[String(m.id),m]));
 visibleRows.forEach(m=>mergedById.set(String(m.id),m));
 const mergedVisibleRows=[...mergedById.values()].sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at)||(String(a.id).localeCompare(String(b.id))));
 c.otherLastReadAt=otherLastReadAt;
 if(c.type==='channels')c.channelReaders=channelReaders;
 c.messages=mergedVisibleRows.map(m=>({...m,mine:m.sender_id===currentUser.id,read:!!(m.sender_id===currentUser.id&&otherLastReadAt&&Date.parse(otherLastReadAt)>=Date.parse(m.created_at)),viewCount:c.type==='channels'?channelReaders.filter(reader=>Date.parse(reader.last_read_at)>=Date.parse(m.created_at)).length:undefined,hidden_at:sm.get(m.id)?.hidden_at??m.hidden_at??null,user_pinned_at:sm.get(m.id)?.pinned_at??m.user_pinned_at??null,reactions:reactionMap.get(m.id)||m.reactions||[]}));
 const hadMessages=!!c.hasMessages;c.hasMessages=hadMessages||rows.length>0;
 c.messagesLoaded=true;
 c.polls=(pollRows||[]).map(p=>({...p,votes:votesByPoll[p.id]||[]}));
 const last=[...c.messages].reverse().find(x=>!x.deleted_for_all_at&&!x.hidden_at);const nextPreview=last?.body||'هنوز پیامی ارسال نشده',nextTime=last?faTime(last.created_at):'';const previewChanged=c.preview!==nextPreview||c.time!==nextTime;c.preview=nextPreview;c.time=nextTime;
 if(activeConversation()?.id===cid){
  // Rebuild message bubbles from the confirmed server rows. The DOM can be cleared or
  // replaced independently of the cached signature, so invalidate it before rendering.
  lastRenderedConversationId=null;
  lastRenderedMessagesSignature=null;
  renderMessages();
  const diagnostic={conversationId:cid,serverRows:rows.length,visibleRows:visibleRows.length,chatMessages:c.messages.length,renderedBubbles:$('messages')?.querySelectorAll('.bubble[data-message-id]').length??0,activeConversation:activeConversation()?.id===cid};
  console.info('[TEXRA message display diagnostic]',diagnostic);
  if(firstPageLoad)requestAnimationFrame(()=>{if(activeConversation()?.id===cid){const area=$('messages');area.scrollTop=area.scrollHeight}});
  markConversationReadIfVisible(cid);
 }
 if(previewChanged||hadMessages!==c.hasMessages)renderChats();
}
async function loadOlderMessages(cid){
 const page=messagePagination.get(cid),chat=chats.find(x=>x.id===cid);
 if(!page?.hasMore||page.loading||!page.oldestCreatedAt||!page.oldestId||!chat)return;
 page.loading=true;
 try{
  const {data,error}=await client.from('messages').select('*').eq('conversation_id',cid)
   .or(`created_at.lt.${page.oldestCreatedAt},and(created_at.eq.${page.oldestCreatedAt},id.lt.${page.oldestId})`)
   .order('created_at',{ascending:false}).order('id',{ascending:false}).limit(MESSAGE_PAGE_SIZE);
  if(error)throw error;
  const olderRows=[...(data||[])].reverse();
  if(!olderRows.length){page.hasMore=false;return}
  const privatePaths=[...new Set(olderRows.filter(m=>m.media_url&&!m.voice_once&&m.voice_expiry_seconds==null&&!m.media_url.startsWith('http://')&&!m.media_url.startsWith('https://')).map(m=>m.media_url))];
  const signedMedia=new Map();
  if(privatePaths.length){
   const {data:signedRows,error:signedError}=await client.storage.from('texra-private-media').createSignedUrls(privatePaths,3600);
   if(signedError)console.warn('Private media signing failed:',signedError.message);
   for(const item of signedRows||[])if(item.path&&item.signedUrl)signedMedia.set(item.path,item.signedUrl);
  }
  const ids=olderRows.map(m=>m.id);
  const [{data:states},{data:reactionRows}]=await Promise.all([
   client.from('message_user_state').select('message_id,hidden_at,pinned_at').eq('user_id',currentUser.id).in('message_id',ids),
   client.from('texra_message_reactions').select('message_id,reaction,user_id').in('message_id',ids)
  ]);
  const stateMap=new Map((states||[]).map(x=>[x.message_id,x]));
  const reactionMap=new Map();
  for(const r of reactionRows||[]){if(!reactionMap.has(r.message_id))reactionMap.set(r.message_id,[]);const list=reactionMap.get(r.message_id),found=list.find(x=>x.reaction===r.reaction);if(found)found.count++;else list.push({reaction:r.reaction,count:1})}
  const mapped=olderRows.map(m=>({...m,media_url:signedMedia.get(m.media_url)||(privatePaths.includes(m.media_url)?null:m.media_url),mine:m.sender_id===currentUser.id,read:!!(m.sender_id===currentUser.id&&chat.otherLastReadAt&&Date.parse(chat.otherLastReadAt)>=Date.parse(m.created_at)),viewCount:chat.type==='channels'?(chat.channelReaders||[]).filter(reader=>Date.parse(reader.last_read_at)>=Date.parse(m.created_at)).length:undefined,hidden_at:stateMap.get(m.id)?.hidden_at||null,user_pinned_at:stateMap.get(m.id)?.pinned_at||null,reactions:reactionMap.get(m.id)||[]}));
  const all=new Map((chat.messages||[]).map(m=>[String(m.id),m]));mapped.forEach(m=>all.set(String(m.id),m));
  chat.messages=[...all.values()].sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at)||(String(a.id).localeCompare(String(b.id))));
  page.oldestCreatedAt=olderRows[0].created_at;page.oldestId=olderRows[0].id;page.hasMore=olderRows.length===MESSAGE_PAGE_SIZE;
  if(activeConversation()?.id===cid)renderMessages();
 }catch(error){console.warn('[TEXRA] Older message page failed:',error);if(activeConversation()?.id===cid)alert('بارگذاری پیام‌های قدیمی‌تر ناموفق بود: '+error.message)}
 finally{page.loading=false}
}
$('messages')?.addEventListener('scroll',()=>{const chat=activeConversation();if(chat&&$('messages').scrollTop<=90)void loadOlderMessages(chat.id)},{passive:true});
let conversationsLoadPromise=null,conversationsLoadAgain=false;
async function loadConversations(){
 if(conversationsLoadPromise){conversationsLoadAgain=true;return conversationsLoadPromise;}
 const task=(async()=>{do{conversationsLoadAgain=false;await loadConversationsNow()}while(conversationsLoadAgain)})();
 conversationsLoadPromise=task.finally(()=>{conversationsLoadPromise=null});
 return conversationsLoadPromise;
}
async function loadConversationsNow(){
 const previousActiveChat=activeConversation();
 const previousActiveId=previousActiveChat?.id||null;
 const {data:mine,error}=await client.from('conversation_members').select('conversation_id,last_read_at,role').eq('user_id',currentUser.id);
 if(error){alert('خطا در دریافت گفتگوها: '+error.message);return}
 const ids=(mine||[]).map(x=>x.conversation_id).filter(Boolean);
 const readMap=new Map((mine||[]).map(x=>[x.conversation_id,x.last_read_at]));
 const myRoleMap=new Map((mine||[]).map(x=>[x.conversation_id,x.role||null]));
 const [{data:blockRows},{data:unreadRows,error:unreadError}]=await Promise.all([
  client.from('texra_user_blocks').select('blocked_id').eq('blocker_id',currentUser.id),
  client.rpc('texra_unread_counts')
 ]);
 blockedUserIds=new Set((blockRows||[]).map(x=>x.blocked_id));
 // فهرست مسدودسازی فقط از دیتابیس خوانده می‌شود؛ کش محلی قدیمی نباید گفتگوهای معتبر را پنهان کند.
 const unreadMap=new Map((unreadRows||[]).map(x=>[x.conversation_id,Number(x.unread_count)||0]));
 const nextChats=[];
 if(ids.length){
  const {data:rows,error:e}=await client.from('conversations').select('*').in('id',ids).order('created_at',{ascending:false});
  if(e){alert('خطا در فهرست گفتگوها: '+e.message);return}
  const validRows=rows||[],conversationIds=validRows.map(x=>x.id);
  const channelIds=validRows.filter(x=>x.conversation_type==='channel').map(x=>x.id);
  const {data:verifiedChannelRows,error:verifiedChannelError}=channelIds.length?await client.from('texra_admin_verified_channels').select('conversation_id').in('conversation_id',channelIds):{data:[],error:null};
  if(verifiedChannelError)console.warn('Verified channel badges unavailable:',verifiedChannelError.message);
  const verifiedChannelIds=new Set((verifiedChannelRows||[]).map(x=>x.conversation_id));
  const [{data:memberRows,error:membersError},latestResults]=await Promise.all([
   client.from('conversation_members').select('conversation_id,user_id').in('conversation_id',conversationIds),
   Promise.all(conversationIds.map(async conversationId=>{
    const result=await client.from('messages').select('conversation_id,body,created_at,deleted_for_all_at').eq('conversation_id',conversationId).is('deleted_for_all_at',null).order('created_at',{ascending:false}).limit(1);
    return {conversationId,...result};
   }))
  ]);
  const latestErrors=latestResults.filter(result=>result.error);
  if(membersError||latestErrors.length){const detail=membersError?.message||latestErrors[0]?.error?.message||'خطای نامشخص';alert('اطلاعات اعضا یا آخرین پیام‌ها کامل دریافت نشد؛ فهرست قبلی حفظ شد. '+detail);return;}
  const recentMessages=latestResults.flatMap(result=>result.data||[]);
  const membersByConversation=new Map();
  for(const member of memberRows||[]){if(!membersByConversation.has(member.conversation_id))membersByConversation.set(member.conversation_id,[]);membersByConversation.get(member.conversation_id).push(member.user_id)}
  const otherIds=[...new Set(validRows.filter(row=>row.conversation_type==='personal').map(row=>(membersByConversation.get(row.id)||[]).find(id=>id!==currentUser.id)).filter(Boolean))];
  // Independent profile, verification and saved-name lookups run together to reduce serial network waits.
  const [{data:profiles,error:profilesError},{data:verifiedUserRows,error:verifiedUserError},{data:contactRows,error:contactNamesError}]=await Promise.all([
   otherIds.length?client.from('texra_profiles').select('user_id,display_name,username,avatar_url').in('user_id',otherIds):Promise.resolve({data:[],error:null}),
   otherIds.length?client.from('texra_admin_verified_users').select('user_id').in('user_id',otherIds):Promise.resolve({data:[],error:null}),
   otherIds.length?client.from('texra_contacts').select('contact_user_id,first_name,last_name').eq('owner_id',currentUser.id).in('contact_user_id',otherIds):Promise.resolve({data:[],error:null})
  ]);
  if(profilesError){alert('پروفایل مخاطبان دریافت نشد؛ فهرست قبلی حفظ شد. '+profilesError.message);return;}
  const profileMap=new Map((profiles||[]).map(p=>[p.user_id,p]));
  if(verifiedUserError)console.warn('Verified user badges unavailable:',verifiedUserError.message);
  else{otherIds.forEach(id=>texraVerifiedUserIds.delete(id));(verifiedUserRows||[]).forEach(x=>texraVerifiedUserIds.add(x.user_id));}
  // Saved contact names are private to the current account.
  if(contactNamesError)console.warn('Saved contact names unavailable:',contactNamesError.message);
  const contactNameMap=new Map((contactRows||[]).map(c=>[String(c.contact_user_id),[c.first_name,c.last_name].filter(Boolean).join(' ').trim()]));
  const latestByConversation=new Map();
  for(const message of recentMessages||[])if(!latestByConversation.has(message.conversation_id))latestByConversation.set(message.conversation_id,message);
  // همه گفتگوهای خصوصی در حافظه می‌مانند؛ گفتگوهای بدون پیام فقط در رابط کاربری پنهان هستند.
  for(const row of validRows){
   const other=(membersByConversation.get(row.id)||[]).find(id=>id!==currentUser.id);
   // گفتگوها حتی با مخاطب مسدودشده در فهرست باقی می‌مانند؛ فقط نوار ارسال جایگزین می‌شود.
   const type=row.conversation_type==='personal'?'personal':row.conversation_type==='channel'?'channels':row.conversation_type==='saved'?'saved':'groups';
   const profile=other?profileMap.get(other):null,last=latestByConversation.get(row.id);
   const previous=chats.find(existing=>existing.id===row.id);
   const savedName=other?contactNameMap.get(String(other))||'':'';
   const isSaved=type==='saved';
   nextChats.push({id:row.id,name:isSaved?'پیام‌های ذخیره‌شده':type==='personal'?(savedName||profile?.display_name||profile?.username||'کاربر TEXRA'):(row.title||'گفتگوی جدید'),avatar:isSaved?'🔖':type==='personal'?'👤':'👥',avatarUrl:isSaved?null:type==='personal'?(profile?.avatar_url||null):(row.avatar_url||null),preview:last?.body||'هنوز پیامی ارسال نشده',time:last?faTime(last.created_at):'',unread:unreadMap.get(row.id)||0,type,otherUserId:isSaved?null:other||null,isVerified:type==='personal'&&(isTexraVerifiedUser(other)||isTexraSupportUsername(profile?.username)),isSystemNotificationAccount:type==='personal'&&String(profile?.username||'').replace(/^@/,'').toLowerCase()==='texra_system',messages:previous?.messages||[],polls:previous?.polls||[],messagesLoaded:!!previous?.messagesLoaded,hasMessages:!!row.has_messages||!!last,lastReadAt:readMap.get(row.id)||null,conversationType:row.conversation_type,isChannelVerified:type==='channels'&&verifiedChannelIds.has(row.id),channelRole:myRoleMap.get(row.id)||null,createdBy:row.created_by||null,memberCount:(membersByConversation.get(row.id)||[]).length,createdAt:row.created_at,lastMessageAt:last?.created_at||null});
  }
 }
 // گفتگوهای تکراری خصوصی برای هر مخاطب یکی می‌شوند: اولویت با گفتگوی دارای پیام و سپس آخرین فعالیت است.
 const dedupedChats=[],personalIndexes=new Map();
 for(const candidate of nextChats){
  if(candidate.type!=='personal'){dedupedChats.push(candidate);continue}
  const key=candidate.otherUserId||candidate.id;
  if(!personalIndexes.has(key)){personalIndexes.set(key,dedupedChats.length);dedupedChats.push(candidate);continue}
  const index=personalIndexes.get(key),existing=dedupedChats[index];
  const candidateTime=Date.parse(candidate.lastMessageAt||candidate.createdAt||0)||0;
  const existingTime=Date.parse(existing.lastMessageAt||existing.createdAt||0)||0;
  const shouldReplace=(candidate.hasMessages&&!existing.hasMessages)||(candidate.hasMessages===existing.hasMessages&&(candidate.hasMessages?candidateTime>existingTime:candidateTime<existingTime));
  if(shouldReplace)dedupedChats[index]=candidate;
 }
 // گفتگوی خالیِ در حال استفاده را نگه دار، اما اگر برای همان مخاطب گفتگوی اصلی وجود دارد، نسخه تکراری نساز.
 if(previousActiveChat?.type==='personal'&&!dedupedChats.some(c=>c.type==='personal'&&(c.otherUserId===previousActiveChat.otherUserId||c.id===previousActiveChat.id)))dedupedChats.unshift(previousActiveChat);
 if(unreadError)console.warn('Unread count unavailable:',unreadError.message);
 dedupedChats.sort((a,b)=>(Date.parse(b.lastMessageAt||b.createdAt||0)||0)-(Date.parse(a.lastMessageAt||a.createdAt||0)||0));
 // A conversation reload can finish after the user has selected another chat.
 // Preserve the selection that is active NOW, not the one captured before network requests.
 const selectedIdAtCommit=activeConversation()?.id||null;
 chats=dedupedChats;
 activeChat=selectedIdAtCommit?chats.findIndex(c=>c.id===selectedIdAtCommit):-1;
 if(activeChat<0&&previousActiveChat?.type==='personal'&&previousActiveChat.otherUserId)activeChat=chats.findIndex(c=>c.type==='personal'&&c.otherUserId===previousActiveChat.otherUserId);
 if(activeChat<0)activeChat=chats.length?0:-1;
 activeChatId=chats[activeChat]?.id||null;
 renderChats();
 if(activeChat>=0){
  const active=chats[activeChat];
  syncChannelSubscriberDock(active);
  connectActiveConversationRealtime(active.id);
  if(!active.messagesLoaded||(active.hasMessages&&!active.messages?.some(m=>!m.hidden_at&&!m.deleted_for_all_at))){active.messagesLoaded=false;renderMessages();await loadMessages(active.id)}
  else{
   renderMessages();
  }
 }else{syncChannelSubscriberDock(null);renderMessages();}
}
async function startConversation(uid,profileOverride=null){
 if(!currentUser||!uid){alert('شناسه کاربر معتبر نیست.');return}
 if(uid===currentUser.id){setMainScreen('chats');return}
 if(personalConversationInFlight.has(uid))return personalConversationInFlight.get(uid);
 const task=(async()=>{
  let index=chats.findIndex(c=>c.type==='personal'&&c.otherUserId===uid);
  if(index>=0){setMainScreen('chats');openChat(index);return}
  const profile=profileOverride?.user_id===uid?profileOverride:(openedProfile?.user_id===uid?openedProfile:null);
  let savedContactName='';
  const {data:savedContact}=await client.from('texra_contacts').select('first_name,last_name').eq('owner_id',currentUser.id).eq('contact_user_id',uid).maybeSingle();
  if(savedContact)savedContactName=[savedContact.first_name,savedContact.last_name].filter(Boolean).join(' ').trim();
  const visibleName=savedContactName||profile?.display_name||profile?.username||'گفتگوی جدید';
  setMainScreen('chats');
  if(window.innerWidth<=850)$('app').classList.add('mobile-chat');
  $('messages').querySelectorAll('.bubble').forEach(el=>el.remove());
  $('activeName').textContent=visibleName;
  $('activeAvatar').textContent='👤';
  $('activeStatus').textContent='در حال اتصال به گفتگو...';
  try{
   const {data:conversationId,error}=await client.rpc('texra_open_personal_conversation',{p_other_user_id:uid});
   if(error)throw error;
   if(!conversationId)throw new Error('شناسه گفتگو از سرور دریافت نشد.');
   const chat={id:conversationId,name:visibleName||'گفتگوی خصوصی',avatar:'👤',isVerified:isTexraVerifiedUser(uid)||!!profile?.is_verified||isTexraSupportUsername(profile?.username),preview:'هنوز پیامی ارسال نشده',time:'',unread:0,type:'personal',otherUserId:uid,messages:[],messagesLoaded:false,hasMessages:false,lastReadAt:null,conversationType:'personal'};
   index=chats.findIndex(c=>c.id===conversationId);
   if(index<0){chats.unshift(chat);index=0}else chats[index]={...chats[index],...chat};
   openChat(index);
  }catch(error){
   $('activeStatus').textContent='اتصال برقرار نشد؛ دوباره تلاش کن.';
   alert('باز کردن گفتگو ناموفق بود: '+error.message);
  }
 })();
 personalConversationInFlight.set(uid,task);
 try{return await task}finally{if(personalConversationInFlight.get(uid)===task)personalConversationInFlight.delete(uid)}
}
let pendingReportTarget=null;
function openUserReportSheet(target){
 if(!target?.id)return;
 pendingReportTarget=target;
 const heading=$('userReportOverlay')?.querySelector('h3');
 if(heading)heading.textContent=target.type==='conversation'?'این گروه یا کانال چه مشکلی دارد؟':'این کاربر چه مشکلی دارد؟';
 $('userReportOverlay')?.classList.add('show');applyBottomNavVisibility();
}
function closeUserReportSheet(){ $('userReportOverlay')?.classList.remove('show');pendingReportTarget=null;applyBottomNavVisibility() }
function closeChatOptions(){$('chatOptionsOverlay').classList.remove('show');applyBottomNavVisibility()}
async function openChatOptions(){const chat=activeConversation();if(!chat)return alert('اول یک گفتگو را باز کن.');const isRoom=['groups','channels'].includes(chat.type);let role=null;if(isRoom){const {data:member}=await client.from('conversation_members').select('role').eq('conversation_id',chat.id).eq('user_id',currentUser.id).maybeSingle();role=member?.role||null;}const visibility={block:chat.type==='personal',delete:chat.type==='personal',deleteAll:chat.type==='personal',leaveConversation:isRoom&&role!=='owner',deletePermanent:isRoom&&role==='owner',reportConversation:isRoom,poll:chat.type!=='saved',manage:isRoom,close:true};$('chatOptionsOverlay').querySelectorAll('[data-chat-action]').forEach(button=>{const hide=visibility[button.dataset.chatAction]===false||visibility[button.dataset.chatAction]===undefined;button.hidden=hide;button.classList.toggle('hidden',hide)});$('chatOptionsOverlay').classList.add('show');applyBottomNavVisibility()}
async function handleChatAction(action){
 const chat=activeConversation();if(!chat)return;closeChatOptions();
 if(action==='close')return;
 if(action==='reportConversation'){
  if(!['groups','channels'].includes(chat.type))return;
  openUserReportSheet({type:'conversation',id:chat.id,name:chat.name||'گفتگو',conversationType:chat.type});
  return;
 }

 if(action==='manage'){if(chat.type==='personal')return alert('مدیریت اعضا و تنظیمات فقط برای گروه‌ها و کانال‌هاست.');
  const {data:member}=await client.from('conversation_members').select('role').eq('conversation_id',chat.id).eq('user_id',currentUser.id).maybeSingle();
  if(!member||!['owner','admin'].includes(member.role))return alert('فقط مالک یا مدیر می‌تواند این بخش را مدیریت کند.');
  const options=[['title','تغییر نام'],['description','ویرایش توضیحات']];
  if(chat.type==='channels')options.push(['public','تغییر عمومی/خصوصی']);
  options.push(['add_member','افزودن عضو با شناسه'],['role','تعیین مدیر'],['remove_member','حذف عضو با شناسه'],['topic','ساخت موضوع'],['invite','ساخت لینک دعوت']);
  const choice=prompt('مدیریت '+chat.name+'\\n'+options.map((item,index)=>(index+1)+' '+item[1]).join('\\n'));
  if(!choice)return;
  const selected=options[Number(choice)-1];if(!selected)return;
  let actionName=selected[0],value=null,target=null;
  if(actionName==='title')value=prompt('نام جدید:');
  else if(actionName==='description')value=prompt('توضیحات:');
  else if(actionName==='public')value=confirm('کانال عمومی باشد؟')?'true':'false';
  else if(['add_member','role','remove_member'].includes(actionName)){
   const username=(prompt('شناسه کاربر را وارد کن (بدون @):')||'').replace(/^@/,'');if(!username)return;
   const {data,error}=await client.rpc('texra_search_users',{p_query:username});if(error)return alert(error.message);
   const user=(data||[]).find(x=>(x.username||'').toLowerCase()===username.toLowerCase());if(!user)return alert('کاربر پیدا نشد.');target=user.user_id;
   if(actionName==='role')value='admin';
  }else if(actionName==='topic')value=prompt('عنوان موضوع:');
  if(['title','description','topic'].includes(actionName)&&!value?.trim())return;
  const {data,error}=await client.rpc('texra_manage_conversation',{p_conversation_id:chat.id,p_action:actionName,p_target_user_id:target,p_value:value});
  if(error){alert('عملیات مدیریت انجام نشد: '+error.message);return}
  if(actionName==='invite'){const url=location.origin+location.pathname+'?invite='+data;try{await navigator.clipboard.writeText(url)}catch(e){}alert('لینک دعوت ساخته شد و در صورت پشتیبانی مرورگر کپی شد:\\n'+url)}
  else{alert('تغییرات ذخیره شد.');await loadConversations()}
  return;
 }
 if(action==='leaveConversation'){
  if(!['groups','channels'].includes(chat.type))return;
  const label=chat.type==='channels'?'کانال':'گروه';
  if(!confirm('از '+label+' «'+chat.name+'» خارج می‌شوی؟ '+(chat.type==='groups'?'اگر مالک باشی، مالکیت به مدیر یا عضو بعدی منتقل می‌شود.':'')))return;
  const {error}=await client.rpc('texra_delete_conversation',{p_conversation_id:chat.id,p_for_everyone:false});
  if(error)return alert('خروج انجام نشد: '+error.message);
  chats=chats.filter(c=>c.id!==chat.id);activeChat=chats.length?0:-1;activeChatId=chats[activeChat]?.id||null;renderChats();renderMessages();if(activeChat>=0&&!chats[activeChat].messagesLoaded){await loadMessages(chats[activeChat].id);renderMessages()}$('app').classList.remove('mobile-chat','chat-screen-open');applyBottomNavVisibility();alert('با موفقیت از '+label+' خارج شدی.');return;
 }
 if(action==='deletePermanent'){
  if(!['groups','channels'].includes(chat.type))return;
  const label=chat.type==='channels'?'کانال':'گروه';
  const typed=prompt('برای حذف دائمی '+label+'، نام دقیق آن را وارد کن:\n'+chat.name);
  if(typed===null)return;
  if(typed.trim()!==String(chat.name||'').trim())return alert('نام واردشده با نام '+label+' مطابقت ندارد؛ حذف انجام نشد.');
  if(!confirm('هشدار: «'+chat.name+'» برای همیشه حذف می‌شود. پیام‌ها، اعضا، نظرسنجی‌ها، لینک دعوت و رسانه‌های آن پاک می‌شوند و این کار قابل بازگشت نیست. ادامه می‌دهی؟'))return;
  try{
   const {data,error}=await client.functions.invoke('texra-delete-community',{body:{conversation_id:chat.id}});
   if(error||data?.error||data?.success!==true)throw new Error(data?.error||error?.message||'پاسخ معتبر از سرور دریافت نشد.');
   chats=chats.filter(c=>c.id!==chat.id);activeChat=chats.length?0:-1;activeChatId=chats[activeChat]?.id||null;
   renderChats();renderMessages();
   if(activeChat>=0&&!chats[activeChat].messagesLoaded){await loadMessages(chats[activeChat].id);renderMessages()}
   $('app').classList.remove('mobile-chat','chat-screen-open');applyBottomNavVisibility();
   alert(label+' و اطلاعات و فایل‌های مرتبط با موفقیت برای همیشه حذف شد.');
  }catch(error){alert('حذف دائمی انجام نشد: '+(error?.message||String(error)))}
  return;
 }
 if(action==='poll'){
  const question=prompt('سؤال نظرسنجی را وارد کن:');if(!question?.trim())return;
  const raw=prompt('گزینه‌ها را با ویرگول جدا کن (حداقل ۲ گزینه):');if(!raw)return;
  const options=raw.split(',').map(x=>x.trim()).filter(Boolean).slice(0,10);if(options.length<2)return alert('حداقل دو گزینه لازم است.');
  const {error}=await client.from('texra_polls').insert({conversation_id:chat.id,created_by:currentUser.id,question:question.trim(),options,is_anonymous:true,multiple_choice:false});
  if(error)alert('ساخت نظرسنجی انجام نشد: '+error.message);else await loadMessages(chat.id);return;
 }
 if(action==='block'){
  if(!chat.otherUserId)return alert('برای این گفتگو شناسه کاربر مقابل در دسترس نیست.');
  if(!confirm('این کاربر در حساب TEXRA مسدود شود؟'))return;
  const {error}=await client.from('texra_user_blocks').upsert({blocker_id:currentUser.id,blocked_id:chat.otherUserId},{onConflict:'blocker_id,blocked_id'});
  if(error){alert('مسدودسازی انجام نشد: '+error.message);return}
  // وضعیت مسدودسازی در دیتابیس ثبت می‌شود و به کش محلی وابسته نیست.
  chats=chats.filter(c=>c.otherUserId!==chat.otherUserId);activeChat=chats.length?0:-1;activeChatId=chats[activeChat]?.id||null;if(activeChat>=0){for(const c of chats)if(!c.messages?.length)await loadMessages(c.id)}renderChats();renderMessages();if(innerWidth<=850)$('app').classList.remove('mobile-chat');alert('کاربر در حساب TEXRA مسدود شد.');return;
 }
 if(action==='delete' || action==='deleteAll'){
  const forEveryone=action==='deleteAll';
  const message=forEveryone
   ?'گفتگو و تمام پیام‌های آن برای هر دو طرف حذف شود؟ این عملیات قابل بازگشت نیست.'
   :'گفتگو فقط از حساب شما حذف شود؟ طرف مقابل همچنان گفتگو و پیام‌های قبلی را خواهد داشت.';
  if(!confirm(message))return;
  const {error}=await client.rpc('texra_delete_conversation',{
   p_conversation_id:chat.id,
   p_for_everyone:forEveryone
  });
  if(error){alert((forEveryone?'حذف دوطرفه':'حذف برای شما')+' انجام نشد: '+error.message);return}
  chats=chats.filter(c=>c.id!==chat.id);
  activeChat=chats.length?0:-1;activeChatId=chats[activeChat]?.id||null;
  renderChats();
  renderMessages();
  if(activeChat>=0 && !chats[activeChat].messagesLoaded){
   await loadMessages(chats[activeChat].id);
   renderMessages();
  }
  $('app').classList.remove('mobile-chat','chat-screen-open');
  applyBottomNavVisibility();
  alert(forEveryone?'گفتگو برای هر دو طرف حذف شد.':'گفتگو از حساب شما حذف شد.');
  return;
 }
}

const readReceiptInFlight=new Set();
async function markConversationReadIfVisible(conversationId){
 if(!conversationId||!currentUser?.id||texraPrivacySettings.read_receipts_enabled===false||activeConversation()?.id!==conversationId||document.visibilityState!=='visible')return;
 if(readReceiptInFlight.has(conversationId))return;
 readReceiptInFlight.add(conversationId);
 try{
  const {error}=await client.rpc('texra_mark_conversation_read',{p_conversation_id:conversationId});
  if(error)console.warn('Read receipt:',error.message);
  else if(activeConversation()?.type==='channels'){
   const chat=activeConversation();
   const {data:readers,error:readersError}=await client.from('conversation_members').select('user_id,last_read_at').eq('conversation_id',conversationId);
   if(readersError)console.warn('[TEXRA channel] refreshing view counts failed:',readersError.message);
   else{chat.channelReaders=(readers||[]).filter(row=>row.last_read_at);(chat.messages||[]).forEach(message=>{message.viewCount=chat.channelReaders.filter(reader=>Date.parse(reader.last_read_at)>=Date.parse(message.created_at)).length});if(activeConversation()?.id===conversationId)renderMessages()}
  }
 }finally{readReceiptInFlight.delete(conversationId)}
}
document.addEventListener('visibilitychange',()=>{
 if(document.visibilityState==='visible'){
  const chat=activeConversation();
  if(chat?.messagesLoaded)markConversationReadIfVisible(chat.id);
 }
});
function applyLiveReadReceipt(conversationId,memberRow){
 const chat=chats.find(item=>item.id===conversationId);
 if(!chat||chat.type!=='personal'||texraPrivacySettings.read_receipts_enabled===false||chat.otherReadReceiptsEnabled===false||!memberRow||memberRow.user_id!==chat.otherUserId)return;
 const next=memberRow.last_read_at||null;
 if(chat.otherLastReadAt===next)return;
 chat.otherLastReadAt=next;
 const stamp=next?Date.parse(next):0;
 let changed=false;
 for(const message of chat.messages||[]){
  if(!message.mine)continue;
  const read=!!(stamp&&Date.parse(message.created_at)<=stamp);
  if(message.read!==read){message.read=read;changed=true}
 }
 if(changed&&activeConversation()?.id===conversationId)renderMessages();
}
function syncChannelSubscriberDock(chat){
 const dock=$('channelSubscriberDock'),form=$('messageForm'),app=$('app');
 if(!dock||!form||!app)return;
 dock.hidden=true;form.hidden=false;app.classList.remove('channel-view-active','channel-chat-active');
 if(!chat||chat.type!=='channels')return;
 app.classList.add('channel-chat-active');
 const canPublish=chat.createdBy===currentUser?.id||chat.channelRole==='owner'||chat.channelRole==='admin';
 if(canPublish){form.hidden=false;dock.hidden=true;app.classList.remove('channel-view-active');return}
 form.hidden=true;dock.hidden=false;app.classList.add('channel-view-active');
 const muted=localStorage.getItem('texra-muted-channel-'+chat.id)==='true';
 const btn=$('channelDockMute');
 if(!btn)return;
 btn.dataset.muted=String(muted);
 $('channelDockMuteLabel').textContent=muted?'فعال‌کردن اعلان‌ها':'بی‌صدا کردن';
 btn.classList.toggle('is-muted',muted);
 btn.onclick=()=>{
  const next=btn.dataset.muted!=='true';btn.dataset.muted=String(next);
  try{localStorage.setItem('texra-muted-channel-'+chat.id,String(next))}catch(e){}
  $('channelDockMuteLabel').textContent=next?'فعال‌کردن اعلان‌ها':'بی‌صدا کردن';
  btn.classList.toggle('is-muted',next);
 };
 $('channelDockProfile').onclick=()=>openConversationInfo();
}
function openChat(target) {
  // Resolve by stable conversation ID when invoked from rendered UI. List indexes
  // can become stale if conversations are inserted, removed, or reordered.
  const i=typeof target==='number'?target:chats.findIndex(chat=>String(chat.id)===String(target));
  if (i < 0 || !chats[i]) return;
  const selectedChat=chats[i];
  const draftInput=$('messageInput');
  if(activeChatId&&draftInput){
   try{localStorage.setItem('texra-draft-'+String(currentUser?.id||'guest')+'-'+String(activeChatId),draftInput.value)}catch(e){}
  }

  if(activeTypingConversationId&&activeTypingConversationId!==selectedChat.id)disconnectConversationTypingRealtime();
  activeChat = i;
  activeChatId = selectedChat.id;
  if(draftInput){
   try{draftInput.value=localStorage.getItem('texra-draft-'+String(currentUser?.id||'guest')+'-'+String(selectedChat.id))||''}catch(e){draftInput.value=''}
   resizeMessageInput();
  }
  syncChannelSubscriberDock(selectedChat);
  connectActiveConversationRealtime(selectedChat.id);
  selectedChat.unread = 0;

  $('app').classList.add('chat-screen-open');
  if (window.innerWidth <= 850) $('app').classList.add('mobile-chat');
  applyBottomNavVisibility();

  renderChats();
  renderMessages();
  if(chats[i].type==='personal')loadChatLastSeen(chats[i]);
  if(chats[i].messagesLoaded&&(!chats[i].hasMessages||chats[i].messages?.some(m=>!m.hidden_at&&!m.deleted_for_all_at)))markConversationReadIfVisible(chats[i].id);
  else{chats[i].messagesLoaded=false;loadMessages(chats[i].id).then(()=>markConversationReadIfVisible(chats[i].id));}

  requestAnimationFrame(() => {
    const area = $('messages');
    if (area) {
      area.scrollTop = area.scrollHeight;
    }
  });
}

function openWallpaper(){$('wallpaperModal').classList.add('show');applyBottomNavVisibility()}
function closeWallpaper(){$('wallpaperModal').classList.remove('show');applyBottomNavVisibility()}

async function showPendingAdminWarnings(){
 const {data,error}=await client.from('texra_admin_user_warnings')
  .select('id,reason,created_at').is('acknowledged_at',null)
  .order('created_at',{ascending:true}).limit(10);
 if(error){console.warn('[TEXRA moderation] warning fetch failed:',error.message);return}
 if(!data?.length)return;
 const message='اخطار مدیریت TEXRA\n\n'+data.map((item,index)=>(index+1)+') '+item.reason).join('\n')+
  (data.length===10?'\n\nبرای مشاهدهٔ اخطارهای بیشتر، با پشتیبانی برنامه تماس بگیر.':'');
 alert(message);
 const ids=data.map(item=>item.id);
 const {error:ackError}=await client.from('texra_admin_user_warnings')
  .update({acknowledged_at:new Date().toISOString()}).in('id',ids);
 if(ackError)console.warn('[TEXRA moderation] warning acknowledgement failed:',ackError.message);
}

let texraOwnProfileCache=null;
async function showDashboard(user){if(!user?.id)return;try{localStorage.setItem('texra-account-meta-'+ACTIVE_ACCOUNT_SLOT,JSON.stringify({id:user.id,email:user.email||'',name:user.user_metadata?.display_name||(user.email?user.email.split('@')[0]:'کاربر TEXRA')}))}catch(e){}if(currentUser?.id===user.id&&document.body.dataset.loaded==='yes')return;if(dashboardInitPromise&&dashboardInitUserId===user.id)return dashboardInitPromise;dashboardInitUserId=user.id;dashboardInitPromise=(async()=>{currentUser=user;texraIsAdmin=isTexraOwner(user);texraAdminPermissions={};if(!texraIsAdmin){try{const {data:staffAccess,error:staffAccessError}=await client.functions.invoke('texra-owner-admin',{body:{action:'my_permissions'}});if(!staffAccessError&&staffAccess?.is_staff){texraIsAdmin=true;texraAdminPermissions=staffAccess.permissions||{}}else if(staffAccessError)console.warn('[TEXRA Admin] permission lookup:',staffAccessError.message)}catch(error){console.warn('[TEXRA Admin] permission lookup:',error?.message||error)}}applyTexraAdminUiAccess();const linkedMain=readTexraAccountMeta('main');const linkedSecond=readTexraAccountMeta('second');const isLinkedAccount=user.id===linkedMain?.id||user.id===linkedSecond?.id;$('manageAccountsBtn')?.classList.toggle('hidden',!isLinkedAccount);connectTexraPresence(user.id);$('loginPage').classList.add('hidden');$('app').classList.remove('hidden');const email=user.email||'';$('profileEmail').textContent=email;$('profileName').textContent=user.user_metadata?.display_name||(email?email.split('@')[0]:'کاربر TEXRA');document.body.dataset.loaded='yes';setMainScreen('chats');const profileTask=(async()=>{const {data:myProfile}=await client.from('texra_profiles').select('user_id,username,display_name,bio,avatar_url,avatar_background_url,music_url,music_name,first_name,last_name,birth_date,channel_id,channel_name,channel_members,channel_last_post').eq('user_id',user.id).maybeSingle();if(myProfile){texraOwnProfileCache={userId:user.id,profile:myProfile};$('profileName').textContent=myProfile.display_name;$('profileEmail').textContent=email+'  ·  @'+myProfile.username;const av=$('sidebarAvatar');if(av)setProfileAvatar(av,myProfile.avatar_url,myProfile.avatar_background_url)}$('settingsName').textContent=$('profileName').textContent;$('settingsEmail').textContent=$('profileEmail').textContent})();const conversationsTask=loadConversations();const storiesTask=loadTexraStories();const warningsTask=showPendingAdminWarnings();await Promise.all([profileTask,conversationsTask,storiesTask,warningsTask]);setWallpaper(localStorage.getItem('texra_wallpaper')||'earth');connectTexraRealtime(user.id);await consumeInviteLink()})().finally(()=>{dashboardInitPromise=null;dashboardInitUserId=null});return dashboardInitPromise}

async function consumeInviteLink(){
 const params=new URLSearchParams(location.search);
 const code=params.get('invite');
 if(!code)return;
 params.delete('invite');
 const cleanUrl=location.pathname+(params.toString()?'?'+params.toString():'')+location.hash;
 history.replaceState(null,'',cleanUrl);
 const {data,error}=await client.rpc('texra_join_by_invite',{p_code:code});
 if(error){alert('پیوستن به گفتگو ناموفق بود: '+error.message);return}
 await loadConversations();
 const index=chats.findIndex(c=>c.id===data);
 if(index>=0)openChat(index);
 setMainScreen('chats');
 alert('با موفقیت به گفتگو پیوستی. ✨');
}

function setProfileAvatar(el,url,bgUrl){el.textContent='';el.style.backgroundImage=bgUrl?'url("'+bgUrl.replace(/"/g,'%22')+'")':'';el.style.backgroundSize='cover';el.style.backgroundPosition='center';if(url){const img=document.createElement('img');img.src=url;img.alt='تصویر پروفایل';img.style.cssText='width:82%;height:82%;border-radius:50%;object-fit:cover;border:3px solid #fff';el.appendChild(img)}else el.textContent='T'}

function showProfileToast(message){let toast=document.getElementById('profileToast');if(!toast){toast=document.createElement('div');toast.id='profileToast';toast.className='profile-toast';document.body.append(toast)}toast.textContent=message;toast.classList.add('show');clearTimeout(toast._hideTimer);toast._hideTimer=setTimeout(()=>toast.classList.remove('show'),1800)}
const TEXRA_CREATOR_USER_ID='755ce692-78cb-4f38-b87b-b053e96b8844';
const TEXRA_SUPPORT_USERNAME='supports';
let texraVerifiedUserIds=new Set();
function isTexraOwnerAccount(userId){return userId===TEXRA_CREATOR_USER_ID;}
function isTexraVerifiedUser(userId){return isTexraOwnerAccount(userId)||texraVerifiedUserIds.has(userId);}
function isTexraSupportUsername(username){return String(username||'').trim().replace(/^@/,'').toLowerCase()===TEXRA_SUPPORT_USERNAME;}
function createVerifiedBadge(){const badge=document.createElement('span');badge.className='verified-mark texra-verified-badge';badge.setAttribute('role','img');badge.setAttribute('aria-label','حساب تأییدشده');badge.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.2 12.4l3.1 3.1 6.7-7"/></svg>';return badge;}
function ownerBadgeSvg(){return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.2 12.4l3.1 3.1 6.7-7"/></svg>';}
function createOwnerVerifiedBadge(){const badge=document.createElement('span');badge.className='verified-mark texra-verified-badge texra-owner-verified-badge';badge.setAttribute('role','img');badge.setAttribute('aria-label','مالک تأییدشده TEXRA');badge.innerHTML=ownerBadgeSvg();return badge;}
let profileScrollBeforeEdit=0;
function formatProfileBirthDate(value){if(!value)return '';const date=new Date(value+'T12:00:00');if(Number.isNaN(date.getTime()))return '';const now=new Date();let age=now.getFullYear()-date.getFullYear();if(now.getMonth()<date.getMonth()||(now.getMonth()===date.getMonth()&&now.getDate()<date.getDate()))age--;const parts=new Intl.DateTimeFormat('fa-IR',{day:'numeric',month:'long',year:'numeric'}).formatToParts(date);const part=k=>parts.find(x=>x.type===k)?.value||'';const dateText=[part('day'),part('month'),part('year')].join(' ');const dateHtml='<span dir="rtl" style="direction:rtl;unicode-bidi:isolate;display:inline-block">'+dateText+'</span>';if(age<0)return dateHtml;const ageText=new Intl.NumberFormat('fa-IR').format(age)+' ساله';return dateHtml+' <span aria-hidden="true">·</span> <span dir="rtl" style="direction:rtl;unicode-bidi:isolate;display:inline-block">'+ageText+'</span>';}
async function openProfile(userId){
 let p,error;
 const cachedOwnProfile=userId===currentUser?.id&&texraOwnProfileCache?.userId===userId?texraOwnProfileCache.profile:null;
 if(cachedOwnProfile){p={...cachedOwnProfile};error=null}else{const result=await client.from('texra_profiles').select('user_id,username,display_name,bio,avatar_url,avatar_background_url,music_url,music_name,first_name,last_name,birth_date,channel_id,channel_name,channel_members,channel_last_post').eq('user_id',userId).maybeSingle();p=result.data;error=result.error;}
 if(error||!p){alert('پروفایل دریافت نشد: '+(error?.message||'کاربر پیدا نشد'));return}
  const {data:birthInfo,error:birthInfoError}=await client.from('texra_profiles').select('birth_date').eq('user_id',userId).maybeSingle();if(birthInfoError){console.warn('Public birth date unavailable:',birthInfoError.message)}else if(birthInfo)p.birth_date=birthInfo.birth_date||null;
  const verifiedProfilePromise=client.from('texra_admin_verified_users').select('user_id').eq('user_id',p.user_id).maybeSingle();
 openedProfile=p;openedProfileIsMine=userId===currentUser.id;
 if(userId===TEXRA_CREATOR_USER_ID&&currentUser?.id&&currentUser.id!==userId){
  const viewKey='texra-profile-view-'+userId+'-'+currentUser.id;
  let lastView=0;try{lastView=Number(localStorage.getItem(viewKey)||0)}catch(e){}
  if(Date.now()-lastView>15*60*1000){
   client.from('texra_profile_views').insert({profile_owner_id:userId,viewer_id:currentUser.id}).then(({error:viewError})=>{
    if(viewError){console.warn('Profile view could not be recorded:',viewError.message);return}
    try{localStorage.setItem(viewKey,String(Date.now()))}catch(e){}
   }).catch(viewError=>console.warn('Profile view could not be recorded:',viewError));
  }
 }
 let savedProfileDisplayName='';const contactAliasPromise=!openedProfileIsMine?client.from('texra_contacts').select('first_name,last_name').eq('owner_id',currentUser.id).eq('contact_user_id',userId).maybeSingle():Promise.resolve({data:null,error:null});const blockStatusPromise=!openedProfileIsMine?client.from('texra_user_blocks').select('blocked_id').eq('blocker_id',currentUser.id).eq('blocked_id',userId).maybeSingle():Promise.resolve({data:null,error:null});const [{data:contactAlias,error:contactAliasError},{data:blockedRow,error:blockStatusError}]=await Promise.all([contactAliasPromise,blockStatusPromise]);if(contactAliasError)console.warn('Saved profile name unavailable:',contactAliasError.message);if(contactAlias)savedProfileDisplayName=[contactAlias.first_name,contactAlias.last_name].filter(Boolean).join(' ').trim();const visibleProfileName=savedProfileDisplayName||p.display_name||'کاربر TEXRA';document.querySelectorAll('[data-profile-tab]').forEach(tab=>tab.classList.toggle('active',openedProfileIsMine?tab.dataset.profileTab==='posts':tab.dataset.profileTab==='media'));$('profileMediaEmpty').textContent=openedProfileIsMine?'هنوز پستی منتشر نشده است.':'رسانه‌ای برای نمایش وجود ندارد.';$('profileChannelContext')?.classList.add('hidden');if(openedProfileIsMine)$('app').classList.remove('mobile-chat','chat-screen-open');const profileModal=$('profileModal');profileModal.classList.toggle('profile-own',openedProfileIsMine);$('profileReportBtn')?.classList.toggle('hidden',openedProfileIsMine);$('profileBlockBtn')?.classList.toggle('hidden',openedProfileIsMine);$('profileBlockBtn')?.querySelector('b')&&( $('profileBlockBtn').querySelector('b').textContent='مسدود کردن کاربر');if(!openedProfileIsMine){if(blockStatusError){showProfileToast('وضعیت مسدودسازی دریافت نشد');}else if(blockedRow){$('profileBlockBtn')?.querySelector('b')&&($('profileBlockBtn').querySelector('b').textContent='رفع مسدودی کاربر');}}document.querySelectorAll('[data-profile-panel]').forEach(el=>el.classList.toggle('hidden',openedProfileIsMine));$('profileNotificationsBtn')?.classList.toggle('hidden',openedProfileIsMine);$('profileToolbarTitle').textContent=openedProfileIsMine?'پروفایل من':'اطلاعات پروفایل';$('profileMoreBtn')?.classList.remove('hidden');$('profileEditTopBtn')?.classList.toggle('hidden',!openedProfileIsMine);$('profileOwnActions')?.classList.toggle('hidden',!openedProfileIsMine);$('profilePhone').textContent='';$('profilePresence').textContent='';$('profilePresence').classList.remove('profile-status-online','profile-status-offline');$('profileBirthDate').innerHTML=formatProfileBirthDate(p.birth_date);$('profileAboutLabel').textContent=openedProfileIsMine?'بیوگرافی من':'بیوگرافی';
 const isOwner=isTexraOwnerAccount(p.user_id),isSupport=isTexraSupportUsername(p.username);
 const applyProfileVerification=()=>{
  const isVerified=isTexraVerifiedUser(p.user_id);
  $('profileVerified').classList.toggle('hidden',!(isVerified||isSupport));
  $('profileVerified').classList.toggle('texra-owner-verified-badge',isOwner);
  $('profileVerified').innerHTML=isOwner?ownerBadgeSvg():'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.2 12.4l3.1 3.1 6.7-7"/></svg>';
  $('profileVerified').setAttribute('aria-label',isOwner?'مالک تأییدشده TEXRA':isSupport?'حساب پشتیبانی رسمی':'حساب تأییدشده');
  $('ownerLabel').classList.toggle('hidden',!(isOwner||isSupport));
  $('ownerLabel').classList.toggle('support-label',isSupport&&!isOwner);
  if(isOwner)$('ownerLabel').textContent='مالک تکسرا';else if(isSupport)$('ownerLabel').textContent='پشتیبانی رسمی TEXRA';
 };
 applyProfileVerification();
 verifiedProfilePromise.then(({data:verifiedProfileRow,error:verifiedProfileError})=>{
  if(verifiedProfileError){console.warn('Verified profile status unavailable:',verifiedProfileError.message);return;}
  if(verifiedProfileRow)texraVerifiedUserIds.add(p.user_id);else texraVerifiedUserIds.delete(p.user_id);
  if(openedProfile?.user_id===userId)applyProfileVerification();
 }).catch(error=>console.warn('Verified profile status unavailable:',error));
 setProfileAvatar($('profilePhoto'),p.avatar_url,p.avatar_background_url);$('profilePhotoHint')?.classList.toggle('hidden',!p.avatar_url);$('profilePhoto').setAttribute('aria-disabled',p.avatar_url?'false':'true');$('publicProfileName').textContent=visibleProfileName;$('publicProfileUsername').textContent='@'+(p.username||'username');$('copyProfileUsername').dataset.username='@'+(p.username||'');const applySavedContactState=(saved)=>{if(openedProfile?.user_id!==userId)return;if(saved){$('profileContactToggle').classList.add('hidden');$('profileRemoveContactBtn')?.classList.remove('hidden')}else{$('profileContactToggle').classList.remove('hidden');$('profileRemoveContactBtn')?.classList.add('hidden')}};$('profileContactToggle').classList.remove('is-contact');$('profileContactToggle').querySelector('span').textContent='افزودن به مخاطبین';$('profileContactToggle').classList.toggle('hidden',openedProfileIsMine);$('profileRemoveContactBtn')?.classList.add('hidden');applySavedContactState(!!contactAlias);migrateLegacyContactsToCloud().then(async migrated=>{if(!migrated||openedProfile?.user_id!==userId)return;const {data:savedContact}=await client.from('texra_contacts').select('contact_user_id').eq('owner_id',currentUser.id).eq('contact_user_id',userId).maybeSingle();applySavedContactState(!!savedContact)}).catch(error=>console.warn('Contact migration unavailable:',error));$('publicProfileBio').textContent=p.bio||'بیو ندارد';$('profileChannelSection').classList.toggle('hidden',!p.channel_id);$('profileChannelEmpty').style.display=p.channel_id?'none':'block';$('profileChannelContent').textContent=p.channel_id&&p.channel_name?p.channel_name:'';$('profileChannelMembers').textContent=p.channel_id&&p.channel_members?(p.channel_members+' مشترک'):'';$('profileChannelDate').textContent=p.channel_id?(p.channel_last_post||''):'';const channelAvatar=$('profileChannelAvatar');channelAvatar.style.backgroundImage='';channelAvatar.textContent=(p.channel_name||'ک').trim().slice(0,1);if(p.channel_id){const profileChannelId=p.channel_id;client.from('conversations').select('avatar_url').eq('id',profileChannelId).maybeSingle().then(({data:channelInfo})=>{if(openedProfile?.user_id!==userId||openedProfile?.channel_id!==profileChannelId||!channelInfo?.avatar_url)return;channelAvatar.textContent='';channelAvatar.style.backgroundImage='url("'+channelInfo.avatar_url.replace(/"/g,'%22')+'")';channelAvatar.style.backgroundSize='cover';channelAvatar.style.backgroundPosition='center'}).catch(error=>console.warn('Profile channel avatar unavailable:',error));}
 $('profileMusicPlayer').innerHTML='';$('profileMusicEmpty').style.display='none';const musicChip=$('profileMusicChip'),musicAudio=$('profileMusicAudio');musicAudio.pause();musicAudio.removeAttribute('src');musicChip.classList.toggle('hidden',!p.music_url);if(p.music_url){musicAudio.src=p.music_url;$('profileMusicTitle').textContent=p.music_name||'موسیقی پروفایل';musicChip.setAttribute('aria-label','پخش '+(p.music_name||'موسیقی پروفایل'))}
 $('publicProfileActions').classList.toggle('hidden',openedProfileIsMine);$('editMyProfileBtn').classList.toggle('hidden',!openedProfileIsMine);$('profileEditor').classList.add('hidden');$('profileModal').classList.remove('profile-editing');
 const profileLayer=$('profileModal');
 const profileNav=document.querySelector('#app #dashboardPanel>nav.bottom-nav');
 if(profileNav&&openedProfileIsMine&&profileNav.parentElement!==document.body)document.body.appendChild(profileNav);
 document.body.classList.add('texra-profile-open');profileLayer.classList.add('show');applyBottomNavVisibility();if(!openedProfileIsMine)loadProfileLastSeen(userId,true);
 if(openedProfileIsMine){$('editDisplayName').value=p.display_name||'';$('editFirstName').value=p.first_name||'';$('editLastName').value=p.last_name||'';$('editBirthDate').value=p.birth_date||'';selectedProfileChannel=p.channel_id?{id:p.channel_id,title:p.channel_name||'کانال متصل'}:null;renderSelectedProfileChannel();$('profileEditFields').classList.remove('hidden');$('channelPickerPanel').classList.add('hidden');$('editUsername').value=p.username||'';$('editBio').value=p.bio||'';$('editUsername').readOnly=false;$('editUsername').title='شناسه کاربری قابل تغییر است'}
}
function returnToProfileView(){const modal=$('profileModal'),card=modal.querySelector('.profile-card');modal.classList.remove('profile-editing');$('profileEditor').classList.add('hidden');$('profileEditFields').classList.remove('hidden');$('channelPickerPanel').classList.add('hidden');$('profileSaveStatus').textContent='';applyBottomNavVisibility();requestAnimationFrame(()=>{card.scrollTop=profileScrollBeforeEdit})}
function closeProfile(){document.body.classList.remove('texra-profile-open');const profileLayer=$('profileModal'),profileNav=document.querySelector('body>nav.bottom-nav'),dashboard=$('dashboardPanel');if(profileNav&&dashboard)dashboard.appendChild(profileNav);profileLayer.classList.remove('show','profile-editing');$('profileEditor').classList.add('hidden');$('profileEditFields').classList.remove('hidden');$('channelPickerPanel').classList.add('hidden');$('profileSaveStatus').textContent='';selectedProfileChannel=null;applyBottomNavVisibility()}
async function uploadProfileFile(file,kind){
 if(!file)return null;const max=kind==='avatar'?5*1024*1024:15*1024*1024;if(file.size>max)throw new Error(kind==='avatar'?'حجم تصویر باید حداکثر 5 مگابایت باشد.':'حجم موسیقی باید حداکثر 15 مگابایت باشد.');
 const ext=(file.name.split('.').pop()|| (kind==='avatar'?'jpg':'mp3')).toLowerCase().replace(/[^a-z0-9]/g,'')||'bin';const path=currentUser.id+'/'+kind+'-'+Date.now()+'-'+crypto.randomUUID()+'.'+ext;
 const {error}=await client.storage.from('texra-media').upload(path,file,{upsert:false,contentType:file.type||undefined});if(error)throw error;return client.storage.from('texra-media').getPublicUrl(path).data.publicUrl;
}
async function saveMyProfile(){
 const status=$('profileSaveStatus'),btn=$('saveProfileBtn');status.textContent='در حال ذخیره...';btn.disabled=true;
 try{
  const isCreatorProfile=openedProfile?.user_id===TEXRA_CREATOR_USER_ID;
  const display=$('editDisplayName').value.trim(),first_name=$('editFirstName').value.trim(),last_name=$('editLastName').value.trim(),birth_date=$('editBirthDate').value||null,channel_id=selectedProfileChannel?.id||null,channel_name=selectedProfileChannel?.title||null,username=$('editUsername').value.trim().replace(/^@/,''),bio=$('editBio').value.trim();
  if(display.length<2)throw new Error('نام نمایشی باید حداقل ۲ حرف باشد.');
  if(!/^[A-Za-z0-9_]{3,24}$/.test(username))throw new Error('نام کاربری باید ۳ تا ۲۴ حرف انگلیسی، عدد یا زیرخط باشد.');
  // شناسه مالک در فرم قفل است؛ هنگام ذخیره نیز مقدار اصلی آن حفظ می‌شود.
  const avatarFile=$('editAvatarFile').files[0],musicFile=$('editMusicFile').files[0];let avatar_url=openedProfile?.avatar_url||null,avatar_background_url=openedProfile?.avatar_background_url||null,music_url=openedProfile?.music_url||null,music_name=openedProfile?.music_name||null;
  if(avatarFile)avatar_url=await uploadProfileFile(avatarFile,'avatar');const avatarBackgroundFile=$('editAvatarBackgroundFile').files[0];if(avatarBackgroundFile)avatar_background_url=await uploadProfileFile(avatarBackgroundFile,'avatar-background');
  if(musicFile){if(!musicFile.type.startsWith('audio/'))throw new Error('لطفاً یک فایل صوتی معتبر انتخاب کن.');music_url=await uploadProfileFile(musicFile,'music');music_name=musicFile.name}
  let channel_members=null;if(channel_id){const {count,error:countError}=await client.from('conversation_members').select('user_id',{count:'exact',head:true}).eq('conversation_id',channel_id);if(countError)throw countError;channel_members=count||0;}const channel_last_post=channel_id&&openedProfile?.channel_id===channel_id?(openedProfile.channel_last_post||null):null;const {data,error}=await client.from('texra_profiles').update({display_name:display,first_name,last_name,birth_date,channel_id,channel_name,channel_members,channel_last_post,username,bio,avatar_url,avatar_background_url,music_url,music_name,updated_at:new Date().toISOString()}).eq('user_id',currentUser.id).select('user_id,username,display_name,bio,avatar_url,avatar_background_url,music_url,music_name,first_name,last_name,birth_date,channel_id,channel_name,channel_members,channel_last_post').single();
  if(error)throw error;data.birth_date=birth_date;openedProfile=data;texraOwnProfileCache={userId:currentUser.id,profile:{...data}};$('profileName').textContent=data.display_name;$('profileEmail').textContent=(currentUser.email||'')+'  ·  @'+data.username;setProfileAvatar($('sidebarAvatar'),data.avatar_url,data.avatar_background_url);$('settingsName').textContent=data.display_name;
  status.textContent='پروفایل با موفقیت ذخیره شد.';
   // Update the visible profile in place; do not reopen the modal or rebuild the editor.
   const creator=data.user_id===TEXRA_CREATOR_USER_ID;
   $('profileVerified').classList.toggle('hidden',!creator);$('ownerLabel').classList.toggle('hidden',!creator);if(creator)$('ownerLabel').textContent='مالک تکسرا';
   setProfileAvatar($('profilePhoto'),data.avatar_url,data.avatar_background_url);
   $('publicProfileName').textContent=data.display_name||'کاربر TEXRA';
   $('publicProfileUsername').textContent='@'+data.username;
   $('publicProfileBio').textContent=data.bio||'هنوز توضیحی نوشته نشده است.';$('profileBirthDate').innerHTML=formatProfileBirthDate(data.birth_date);
   $('profileChannelEmpty').style.display=data.channel_id?'none':'block';
   $('profileChannelContent').textContent=data.channel_id&&data.channel_name?data.channel_name:'';$('profileChannelMembers').textContent=data.channel_id&&data.channel_members?(data.channel_members+' مشترک'):'';$('profileChannelDate').textContent=data.channel_id?(data.channel_last_post||''):'';
   $('profileMusicPlayer').innerHTML='';$('profileMusicEmpty').style.display='none';$('profileMusicChip').classList.toggle('hidden',!data.music_url);$('profileMusicAudio').pause();$('profileMusicAudio').removeAttribute('src');if(data.music_url){$('profileMusicAudio').src=data.music_url;$('profileMusicTitle').textContent=data.music_name||'موسیقی پروفایل'}
   $('profileEditor').classList.add('hidden');$('profileEditFields').classList.remove('hidden');$('channelPickerPanel').classList.add('hidden');$('profileModal').classList.remove('profile-editing');applyBottomNavVisibility();$('saveProfileBtn').blur();
   const profileCard=$('profileModal').querySelector('.profile-card');requestAnimationFrame(()=>{profileCard.scrollTop=profileScrollBeforeEdit});
 }catch(e){status.textContent='خطا: '+e.message}finally{btn.disabled=false}
}
function renderSelectedProfileChannel(){const name=$('editChannelSelectedName'),add=$('addProfileChannelBtn'),remove=$('removeProfileChannelBtn');if(!name)return;name.textContent=selectedProfileChannel?.title||'هنوز کانالی انتخاب نشده است';add.textContent=selectedProfileChannel?'تغییر کانال':'＋ افزودن کانال';remove.classList.toggle('hidden',!selectedProfileChannel)}
async function openProfileChannelPicker(){if(!currentUser?.id)return;$('profileSaveStatus').textContent='';$('profileEditFields').classList.add('hidden');$('channelPickerPanel').classList.remove('hidden');applyBottomNavVisibility();const list=$('profileChannelChoices');list.replaceChildren();const loading=document.createElement('p');loading.className='profile-note';loading.textContent='در حال دریافت کانال‌ها...';list.append(loading);try{await loadConversations();const ids=[...new Set(chats.filter(c=>c.type==='channels').map(c=>c.id))];if(!ids.length){list.replaceChildren();const empty=document.createElement('p');empty.className='profile-note';empty.textContent='هنوز کانالی در فهرست گفتگوهایت وجود ندارد. ابتدا یک کانال بساز یا وارد کانال خودت شو.';list.append(empty);return}const {data,error}=await client.from('conversations').select('id,title,avatar_url,created_by,conversation_type').in('id',ids).eq('conversation_type','channel').eq('created_by',currentUser.id).order('created_at',{ascending:false});if(error)throw error;list.replaceChildren();if(!data?.length){const empty=document.createElement('p');empty.className='profile-note';empty.textContent='کانالی که سازنده‌اش خودت باشی در گفتگوها پیدا نشد.';list.append(empty);return}data.forEach(channel=>{const row=document.createElement('button');row.type='button';row.className='profile-channel-choice';const avatar=document.createElement('span');avatar.className='profile-channel-choice-avatar';avatar.textContent='▣';const details=document.createElement('span');details.className='profile-channel-choice-details';const title=document.createElement('strong');title.textContent=channel.title||'کانال بدون نام';const hint=document.createElement('small');hint.textContent='کانال ساخته‌شده توسط شما';details.append(title,hint);const arrow=document.createElement('span');arrow.textContent='‹';row.append(avatar,details,arrow);row.addEventListener('click',()=>{selectedProfileChannel={id:channel.id,title:channel.title||'کانال بدون نام'};renderSelectedProfileChannel();$('channelPickerPanel').classList.add('hidden');$('profileEditFields').classList.remove('hidden');applyBottomNavVisibility()});list.append(row)})}catch(error){list.replaceChildren();const msg=document.createElement('p');msg.className='profile-note';msg.textContent='دریافت کانال‌ها ناموفق بود: '+error.message;list.append(msg)}}
$('addProfileChannelBtn').addEventListener('click',openProfileChannelPicker);$('backFromChannelPicker').addEventListener('click',()=>{$('channelPickerPanel').classList.add('hidden');$('profileEditFields').classList.remove('hidden');applyBottomNavVisibility()});$('removeProfileChannelBtn').addEventListener('click',()=>{selectedProfileChannel=null;renderSelectedProfileChannel()});
$('profileClose').addEventListener('click',()=>{$('profileModal').classList.contains('profile-editing')?returnToProfileView():closeProfile()});$('profileModal').addEventListener('click',e=>{if(e.target===$('profileModal'))closeProfile()});
 function openFullProfilePhoto(){const avatarImage=$('profilePhoto')?.querySelector('img');if(!avatarImage?.src)return;const viewer=$('profileImageViewer'),fullImage=$('profileImageFull');fullImage.src=avatarImage.src;viewer.classList.add('show');viewer.setAttribute('aria-hidden','false');document.body.classList.add('profile-image-open')}
 function closeFullProfilePhoto(){const viewer=$('profileImageViewer');if(!viewer)return;viewer.classList.remove('show');viewer.setAttribute('aria-hidden','true');$('profileImageFull').removeAttribute('src');document.body.classList.remove('profile-image-open')}
 $('profilePhoto')?.addEventListener('click',openFullProfilePhoto);
 $('profilePhoto')?.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openFullProfilePhoto()}});
 $('profileImageBackBtn')?.addEventListener('click',closeFullProfilePhoto);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('profileImageViewer')?.classList.contains('show'))closeFullProfilePhoto()});

$('sidebarProfile').addEventListener('click',()=>currentUser&&openProfile(currentUser.id));$('sidebarProfile').addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();currentUser&&openProfile(currentUser.id)}});
const TEXRA_SUPPORT_AGENT_ID='4ca06e1d-75ae-4092-8834-0405eeff8d92';
let supportCenterAgentMode=false,supportCenterTickets=[],activeSupportTicketId=null;
const supportStatusLabels={new:'جدید',in_progress:'در حال بررسی',answered:'پاسخ داده‌شده',closed:'بسته‌شده'};
const supportCategoryLabels={account:'حساب کاربری',bug:'گزارش خطا',security:'امنیت',suggestion:'پیشنهاد',other:'سایر'};
function supportAdminStatus(message,isError=false){
 const el=$('supportCenterStatus');if(!el)return;
 el.textContent=message;el.classList.toggle('is-error',!!isError);
}
async function supportAdminCall(action,payload={}){
 const {data,error}=await client.functions.invoke('texra-support-admin',{body:{action,...payload}});
 if(error)throw new Error(data?.error||error.message||'ارتباط با مرکز پشتیبانی برقرار نشد.');
 if(data?.error)throw new Error(data.error);
 return data||{};
}
function ensureSupportCenter(){
 if($('texraSupportCenter'))return;
 const overlay=document.createElement('div');overlay.id='texraSupportCenter';overlay.className='texra-support-overlay';
 overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');overlay.setAttribute('aria-labelledby','supportCenterTitle');
 overlay.innerHTML=`
 <section class="texra-support-card">
  <header class="texra-support-header">
   <div><span class="texra-support-eyebrow">TEXRA SUPPORT CENTER</span><h2 id="supportCenterTitle">مرکز پشتیبانی TEXRA</h2><p id="supportCenterSubtitle">ثبت درخواست و پیگیری پاسخ‌ها</p></div>
   <button type="button" id="supportCenterClose" aria-label="بستن">×</button>
  </header>
  <div class="texra-support-status" id="supportCenterStatus" role="status">در حال آماده‌سازی...</div>
  <div class="texra-support-toolbar">
   <button type="button" id="supportNewTicketBtn">＋ درخواست جدید</button>
   <select id="supportTicketFilter" aria-label="فیلتر وضعیت"><option value="all">همه درخواست‌ها</option><option value="new">جدید</option><option value="in_progress">در حال بررسی</option><option value="answered">پاسخ‌داده‌شده</option><option value="closed">بسته‌شده</option></select>
   <button type="button" id="supportRefreshBtn" aria-label="تازه‌سازی">↻</button>
  </div>
  <nav class="texra-support-tabs hidden" id="supportCenterTabs"><button type="button" data-support-tab="tickets" class="active">درخواست‌های پشتیبانی</button><button type="button" data-support-tab="reports">گزارش‌های کاربران</button></nav>
  <div class="texra-support-grid">
   <aside class="texra-support-list-pane"><div class="texra-support-list-heading" id="supportListHeading">درخواست‌های من</div><div id="supportTicketList" class="texra-support-ticket-list"><p class="texra-support-empty">در حال دریافت درخواست‌ها...</p></div></aside>
   <section class="texra-support-thread-pane" id="supportThreadPane">
    <div class="texra-support-empty-state" id="supportThreadEmpty"><b>✦</b><strong>یک درخواست را انتخاب کن</strong><span>برای مشاهده پیام‌ها، از فهرست کناری یک درخواست را باز کن.</span></div>
    <div class="texra-support-thread hidden" id="supportThreadContent">
     <header class="texra-support-thread-head"><button type="button" id="supportThreadBack" aria-label="بازگشت">‹</button><div><h3 id="supportThreadTitle">درخواست پشتیبانی</h3><small id="supportThreadMeta"></small></div><div class="texra-support-status-control" id="supportStatusControl"><select id="supportThreadStatus"><option value="new">جدید</option><option value="in_progress">در حال بررسی</option><option value="answered">پاسخ‌داده‌شده</option><option value="closed">بسته‌شده</option></select><button type="button" id="supportSaveStatusBtn">ثبت</button></div></header>
     <div class="texra-support-messages" id="supportMessages"></div>
     <form class="texra-support-reply" id="supportReplyForm"><textarea id="supportReplyInput" maxlength="4000" rows="2" placeholder="پیامت را بنویس..." required></textarea><button type="submit" id="supportReplySendBtn">ارسال</button></form>
    </div>
   </section>
  </div>
  <section class="texra-support-reports hidden" id="supportReportsView">
   <div class="texra-support-reports-toolbar"><strong>گزارش‌های ثبت‌شده توسط کاربران</strong><div><select id="supportReportFilter" aria-label="وضعیت گزارش"><option value="all">همه گزارش‌ها</option><option value="open">باز</option><option value="reviewing">در حال بررسی</option><option value="resolved">رسیدگی‌شده</option><option value="rejected">ردشده</option></select><button type="button" id="supportReportRefreshBtn">↻ تازه‌سازی</button></div></div>
   <div id="supportReportsList" class="texra-support-reports-list"><p class="texra-support-empty">در حال دریافت گزارش‌ها...</p></div>
  </section>
  <form class="texra-support-new-ticket hidden" id="supportNewTicketForm">
   <div class="texra-support-form-head"><div><h3>ثبت درخواست جدید</h3><p>موضوع را دقیق بنویس تا سریع‌تر راهنمایی‌ات کنیم.</p></div><button type="button" id="supportCancelNewTicket">×</button></div>
   <label>عنوان درخواست<input id="supportTicketSubject" maxlength="100" minlength="4" placeholder="مثلاً مشکل ورود به حساب" required></label>
   <label>دسته‌بندی<select id="supportTicketCategory"><option value="account">حساب کاربری</option><option value="bug">گزارش خطا</option><option value="security">امنیت</option><option value="suggestion">پیشنهاد</option><option value="other">سایر</option></select></label>
   <label>شرح درخواست<textarea id="supportTicketMessage" maxlength="4000" rows="4" placeholder="مشکل یا درخواستت را توضیح بده..." required></textarea></label>
   <div class="texra-support-form-actions"><button type="button" id="supportCancelNewTicketBottom">انصراف</button><button type="submit" id="supportSubmitTicket">ارسال درخواست</button></div>
  </form>
  <footer class="texra-support-footnote">درخواست‌ها و پیام‌ها فقط برای صاحب درخواست و حساب رسمی پشتیبانی قابل مشاهده‌اند.</footer>
 </section>`;
 document.body.append(overlay);
 $('supportCenterClose').addEventListener('click',closeSupportCenter);
 overlay.addEventListener('click',e=>{if(e.target===overlay)closeSupportCenter()});
 $('supportRefreshBtn').addEventListener('click',()=>loadSupportTickets());
 $('supportTicketFilter').addEventListener('change',()=>loadSupportTickets());
 $('supportNewTicketBtn').addEventListener('click',showNewSupportTicketForm);
 $('supportCancelNewTicket').addEventListener('click',hideNewSupportTicketForm);
 $('supportCancelNewTicketBottom').addEventListener('click',hideNewSupportTicketForm);
 $('supportThreadBack').addEventListener('click',()=>$('texraSupportCenter').classList.remove('is-thread-open'));
 $('supportNewTicketForm').addEventListener('submit',submitNewSupportTicket);
 $('supportReplyForm').addEventListener('submit',sendSupportReply);
 $('supportSaveStatusBtn').addEventListener('click',saveSupportTicketStatus);
 $('supportReportFilter').addEventListener('change',loadSupportReports);
 $('supportReportRefreshBtn').addEventListener('click',loadSupportReports);
 document.querySelectorAll('[data-support-tab]').forEach(btn=>btn.addEventListener('click',()=>setSupportCenterTab(btn.dataset.supportTab)));
}
function closeSupportCenter(){
 $('texraSupportCenter')?.classList.remove('show','is-thread-open','is-new-ticket');
 $('supportNewTicketForm')?.classList.add('hidden');
 $('supportThreadContent')?.classList.add('hidden');
 $('supportThreadEmpty')?.classList.remove('hidden');
 activeSupportTicketId=null;applyBottomNavVisibility();
}
function showNewSupportTicketForm(){
 if(supportCenterAgentMode)return;
 $('texraSupportCenter').classList.add('is-new-ticket');
 $('texraSupportCenter').classList.remove('is-thread-open');
 $('supportNewTicketForm').classList.remove('hidden');
 $('supportThreadContent').classList.add('hidden');
 $('supportThreadEmpty').classList.add('hidden');
 $('supportTicketSubject').focus();
}
function hideNewSupportTicketForm(){
 $('texraSupportCenter').classList.remove('is-new-ticket');
 $('supportNewTicketForm').classList.add('hidden');
 $('supportThreadEmpty').classList.remove('hidden');
 $('supportThreadContent').classList.add('hidden');
}
function renderSupportTicketList(){
 const area=$('supportTicketList');if(!area)return;area.replaceChildren();
 if(!supportCenterTickets.length){
  const empty=document.createElement('p');empty.className='texra-support-empty';empty.textContent=supportCenterAgentMode?'درخواستی با این وضعیت وجود ندارد.':'هنوز درخواستی ثبت نکرده‌ای.';area.append(empty);return;
 }
 supportCenterTickets.forEach(ticket=>{
  const button=document.createElement('button');button.type='button';button.className='texra-support-ticket'+(ticket.id===activeSupportTicketId?' active':'');
  const top=document.createElement('span');top.className='texra-support-ticket-top';
  const title=document.createElement('b');title.textContent=ticket.subject;top.append(title);
  const status=document.createElement('i');status.textContent=supportStatusLabels[ticket.status]||ticket.status;status.dataset.status=ticket.status;top.append(status);
  const meta=document.createElement('small');
  const person=supportCenterAgentMode?(ticket.profile?.display_name||ticket.profile?.username||'کاربر TEXRA'):'درخواست '+supportCategoryLabels[ticket.category];
  meta.textContent=person+' · '+new Date(ticket.updated_at).toLocaleDateString('fa-IR');
  const preview=document.createElement('span');preview.className='texra-support-ticket-preview';
  preview.textContent=ticket.latest_message?.body||supportCategoryLabels[ticket.category]||'درخواست پشتیبانی';
  button.append(top,meta,preview);button.addEventListener('click',()=>openSupportTicket(ticket.id));area.append(button);
 });
}
async function loadSupportTickets(){
 if(!currentUser?.id)return;
 supportAdminStatus('در حال دریافت درخواست‌ها...');
 $('supportRefreshBtn').disabled=true;
 try{
  const status=supportCenterAgentMode?$('supportTicketFilter').value:'all';
  const result=await supportAdminCall(supportCenterAgentMode?'list_tickets':'list_my_tickets',supportCenterAgentMode?{status}:{});
  supportCenterTickets=result.tickets||[];renderSupportTicketList();
  supportAdminStatus(supportCenterAgentMode?'فهرست درخواست‌های کاربران به‌روز شد.':'درخواست‌های تو به‌روز شد.');
  if(activeSupportTicketId&&supportCenterTickets.some(t=>t.id===activeSupportTicketId))await openSupportTicket(activeSupportTicketId,true);
  else if(activeSupportTicketId){activeSupportTicketId=null;$('supportThreadContent').classList.add('hidden');$('supportThreadEmpty').classList.remove('hidden')}
 }catch(error){supportAdminStatus(error.message,true);const area=$('supportTicketList');area.replaceChildren();const p=document.createElement('p');p.className='texra-support-empty';p.textContent=error.message;area.append(p)}
 finally{$('supportRefreshBtn').disabled=false}
}
async function openSupportTicket(ticketId,silent=false){
 if(!ticketId)return;activeSupportTicketId=ticketId;
 $('texraSupportCenter').classList.remove('is-new-ticket');$('supportNewTicketForm').classList.add('hidden');
 if(!silent)supportAdminStatus('در حال باز کردن درخواست...');
 try{
  const result=await supportAdminCall('get_ticket',{ticket_id:ticketId});
  const ticket=result.ticket,profile=result.profile;
  $('supportThreadTitle').textContent=ticket.subject;
  $('supportThreadMeta').textContent=(supportCategoryLabels[ticket.category]||'پشتیبانی')+' · '+(supportStatusLabels[ticket.status]||ticket.status)+(supportCenterAgentMode?' · '+(profile?.display_name||profile?.username||'کاربر'):'');
  $('supportThreadStatus').value=ticket.status;
  $('supportStatusControl').classList.toggle('hidden',!supportCenterAgentMode);
  const area=$('supportMessages');area.replaceChildren();
  (result.messages||[]).forEach(message=>{
   const mine=message.sender_id===currentUser.id;
   const bubble=document.createElement('article');bubble.className='texra-support-message'+(mine?' mine':'');
   const who=document.createElement('small');who.textContent=mine?(supportCenterAgentMode?'پشتیبانی TEXRA':'شما'):(supportCenterAgentMode?(profile?.display_name||profile?.username||'کاربر'):'پشتیبانی TEXRA');
   const body=document.createElement('p');body.textContent=message.body;
   const time=document.createElement('time');time.textContent=new Date(message.created_at).toLocaleString('fa-IR',{dateStyle:'short',timeStyle:'short'});
   bubble.append(who,body,time);area.append(bubble);
  });
  $('supportThreadContent').classList.remove('hidden');$('supportThreadEmpty').classList.add('hidden');
  $('texraSupportCenter').classList.add('is-thread-open');$('supportMessages').scrollTop=$('supportMessages').scrollHeight;
  if(!silent)supportAdminStatus('درخواست باز شد.');
  renderSupportTicketList();
 }catch(error){supportAdminStatus(error.message,true)}
}
async function submitNewSupportTicket(event){
 event.preventDefault();const button=$('supportSubmitTicket');if(button.disabled)return;
 const subject=$('supportTicketSubject').value.trim(),category=$('supportTicketCategory').value,message=$('supportTicketMessage').value.trim();
 button.disabled=true;button.textContent='در حال ارسال...';
 try{
  const result=await supportAdminCall('create_ticket',{subject,category,message});
  $('supportNewTicketForm').reset();$('texraSupportCenter').classList.remove('is-new-ticket');
  await loadSupportTickets();await openSupportTicket(result.ticket.id);
 }catch(error){supportAdminStatus(error.message,true)}
 finally{button.disabled=false;button.textContent='ارسال درخواست'}
}
async function sendSupportReply(event){
 event.preventDefault();if(!activeSupportTicketId)return;
 const input=$('supportReplyInput'),button=$('supportReplySendBtn'),message=input.value.trim();if(!message||button.disabled)return;
 button.disabled=true;
 try{
  await supportAdminCall('send_message',{ticket_id:activeSupportTicketId,message});
  input.value='';await loadSupportTickets();
 }catch(error){supportAdminStatus(error.message,true)}
 finally{button.disabled=false}
}
async function saveSupportTicketStatus(){
 if(!supportCenterAgentMode||!activeSupportTicketId)return;
 const button=$('supportSaveStatusBtn');button.disabled=true;
 try{
  await supportAdminCall('set_status',{ticket_id:activeSupportTicketId,status:$('supportThreadStatus').value});
  await loadSupportTickets();supportAdminStatus('وضعیت درخواست تغییر کرد.');
 }catch(error){supportAdminStatus(error.message,true)}
 finally{button.disabled=false}
}
function setSupportCenterTab(tab){
 if(!supportCenterAgentMode)tab='tickets';
 const reports=tab==='reports';
 document.querySelectorAll('[data-support-tab]').forEach(btn=>btn.classList.toggle('active',btn.dataset.supportTab===tab));
 $('texraSupportCenter').classList.toggle('is-reports-view',reports);
 $('supportReportsView').classList.toggle('hidden',!reports);
 if(reports)loadSupportReports();else loadSupportTickets();
}
const supportReportStatusLabels={open:'باز',reviewing:'در حال بررسی',resolved:'رسیدگی‌شده',rejected:'ردشده'};
async function loadSupportReports(){
 if(!supportCenterAgentMode)return;
 const area=$('supportReportsList');if(!area)return;
 area.replaceChildren();const loading=document.createElement('p');loading.className='texra-support-empty';loading.textContent='در حال دریافت گزارش‌ها...';area.append(loading);
 $('supportReportRefreshBtn').disabled=true;
 try{
  const result=await supportAdminCall('list_reports',{status:$('supportReportFilter').value});
  area.replaceChildren();
  if(!result.reports?.length){const empty=document.createElement('p');empty.className='texra-support-empty';empty.textContent='گزارشی با این وضعیت وجود ندارد.';area.append(empty);return}
  result.reports.forEach(report=>{
   const card=document.createElement('article');card.className='texra-support-report-card';
   const head=document.createElement('div');head.className='texra-support-report-head';
   const title=document.createElement('strong');title.textContent=report.reason||'گزارش بدون عنوان';
   const status=document.createElement('span');status.dataset.status=report.status;status.textContent=supportReportStatusLabels[report.status]||report.status;
   head.append(title,status);
   const meta=document.createElement('small');const reporter=report.reporter?.display_name||report.reporter?.username||'کاربر TEXRA';
   const targetType=report.target_type==='user'?'کاربر':report.target_type==='message'?'پیام':'گروه یا کانال';
   meta.textContent='گزارش‌دهنده: '+reporter+(report.reporter?.username?' · @'+report.reporter.username:'')+' · مورد: '+targetType+' · '+new Date(report.created_at).toLocaleString('fa-IR');
   const details=document.createElement('p');details.textContent=report.details||'توضیح بیشتری ثبت نشده است.';
   const target=document.createElement('small');target.className='texra-support-report-target';target.textContent='شناسه مورد گزارش‌شده: '+report.target_id;
   const controls=document.createElement('div');controls.className='texra-support-report-controls';
   const select=document.createElement('select');[['open','باز'],['reviewing','در حال بررسی'],['resolved','رسیدگی‌شده'],['rejected','ردشده']].forEach(([value,label])=>{const option=document.createElement('option');option.value=value;option.textContent=label;select.append(option)});select.value=report.status;
   const save=document.createElement('button');save.type='button';save.textContent='ثبت وضعیت';save.addEventListener('click',async()=>{
    save.disabled=true;try{await supportAdminCall('update_report',{report_id:report.id,status:select.value});await loadSupportReports();supportAdminStatus('وضعیت گزارش به‌روزرسانی شد.')}catch(error){supportAdminStatus(error.message,true);save.disabled=false}
   });
   controls.append(select,save);card.append(head,meta,details,target,controls);area.append(card);
  });
  supportAdminStatus('گزارش‌ها به‌روز شدند.');
 }catch(error){area.replaceChildren();const failed=document.createElement('p');failed.className='texra-support-empty';failed.textContent=error.message;area.append(failed);supportAdminStatus(error.message,true)}
 finally{$('supportReportRefreshBtn').disabled=false}
}
async function openSupportCenter(){
 if(!currentUser?.id)return alert('ابتدا وارد حساب TEXRA شو.');
 ensureSupportCenter();
 supportCenterAgentMode=currentUser.id===TEXRA_SUPPORT_AGENT_ID;
 $('supportCenterTitle').textContent=supportCenterAgentMode?'پنل مدیریت پشتیبانی':'مرکز پشتیبانی TEXRA';
 $('supportCenterSubtitle').textContent=supportCenterAgentMode?'مدیریت درخواست‌ها و گزارش‌های کاربران':'ثبت درخواست و پیگیری پاسخ‌ها';
 $('supportListHeading').textContent=supportCenterAgentMode?'درخواست‌های کاربران':'درخواست‌های من';
 $('supportNewTicketBtn').classList.toggle('hidden',supportCenterAgentMode);
 $('supportTicketFilter').classList.toggle('hidden',!supportCenterAgentMode);
 $('supportStatusControl').classList.toggle('hidden',!supportCenterAgentMode);
 $('supportCenterTabs').classList.toggle('hidden',!supportCenterAgentMode);
 $('supportTicketFilter').value='all';$('supportReportFilter').value='all';
 $('supportNewTicketForm').classList.add('hidden');
 $('texraSupportCenter').classList.remove('is-new-ticket','is-thread-open','is-reports-view');
 $('texraSupportCenter').classList.add('show');
 $('supportThreadContent').classList.add('hidden');$('supportThreadEmpty').classList.remove('hidden');
 $('supportReportsView').classList.add('hidden');
 activeSupportTicketId=null;applyBottomNavVisibility();
 if(supportCenterAgentMode)setSupportCenterTab('tickets');else await loadSupportTickets();
}
$('supportContactBtn')?.addEventListener('click',openSupportCenter);
$('settingsProfileCard').addEventListener('click',()=>currentUser&&openProfile(currentUser.id));$('editMyProfileBtn').addEventListener('click',()=>{const profileCard=$('profileModal').querySelector('.profile-card');profileScrollBeforeEdit=profileCard.scrollTop;$('profileEditor').classList.remove('hidden');$('profileModal').classList.add('profile-editing');profileCard.scrollTop=0;$('profileSaveStatus').textContent='';applyBottomNavVisibility()});$('saveProfileBtn').addEventListener('click',saveMyProfile);
$('profileMessageBtn').addEventListener('click',async()=>{
 if(!openedProfile?.user_id)return alert('اطلاعات این کاربر در دسترس نیست.');
 const targetUserId=openedProfile.user_id;
 $('profileMessageBtn').disabled=true;
 try{closeProfile();await startConversation(targetUserId)}
 finally{$('profileMessageBtn').disabled=false}
});

async function logout(){
 const {error}=await client.auth.signOut();if(error){alert('خطا در خروج: '+error.message);return}
 currentUser=null;document.body.dataset.loaded='';if(texraPresenceChannel){client.removeChannel(texraPresenceChannel);texraPresenceChannel=null}if(lastSeenHeartbeatTimer){clearInterval(lastSeenHeartbeatTimer);lastSeenHeartbeatTimer=null}texraOnlineUsers.clear();if(realtimeRefreshTimer){clearTimeout(realtimeRefreshTimer);realtimeRefreshTimer=null}for(const timer of realtimeMessageTimers.values())clearTimeout(timer);realtimeMessageTimers.clear();if(realtimeChannel){client.removeChannel(realtimeChannel);realtimeChannel=null}$('app').classList.add('hidden');$('loginPage').classList.remove('hidden');applyBottomNavVisibility();showLogin('با موفقیت از حساب خارج شد.',true);
}
$('sendBtn').addEventListener('click',async()=>{
 const email=$('email').value.trim().toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){showLogin('لطفاً ایمیل معتبر وارد کن.');return}
 $('sendBtn').disabled=true;showLogin('در حال ارسال لینک ورود...');
 try{const {error}=await client.auth.signInWithOtp({email,options:{shouldCreateUser:true,emailRedirectTo:(window.TEXRA_NATIVE_APP?'texra://auth-callback':location.origin+location.pathname)}});if(error)throw error;showLogin('لینک ورود به ایمیلت ارسال شد. ایمیلت رو بررسی کن.',true)}
 catch(error){showLogin('خطا در ارسال ایمیل: '+error.message)}finally{$('sendBtn').disabled=false}
});

function isTexraOwner(user){return !!user&&user.id===TEXRA_CREATOR_USER_ID}
let texraIsAdmin=false,texraAdminPermissions={};
function texraAdminCan(permission){return isTexraOwner(currentUser)||texraAdminPermissions?.[permission]===true}
function applyTexraAdminUiAccess(){
 const section=$('ownerAdminSection');
 section?.classList.toggle('hidden',!texraIsAdmin);
 $('ownerAdminTitle').textContent=isTexraOwner(currentUser)?'پنل مالک':'پنل مدیریت TEXRA';
 const adminOwner=isTexraOwner(currentUser);const adminHeader=document.querySelector('.owner-admin-header p');if(adminHeader)adminHeader.textContent=adminOwner?'مدیریت مرکزی و نظارت بر سامانه':'ابزارهای مدیریتی مجاز برای مدیر ارشد';const adminFootnote=document.querySelector('.owner-admin-footnote');if(adminFootnote)adminFootnote.textContent=adminOwner?'دسترسی این پنل در سرور برای حساب مالک اصلی بررسی می‌شود؛ کلید محرمانه سرور در مرورگر قرار نگرفته است.':'دسترسی هر عملیات در سرور و بر اساس مجوزهای اختصاصی مدیر ارشد بررسی می‌شود.';
 $('ownerAdminSection')?.querySelector('b')?.replaceChildren(document.createTextNode(adminOwner?'پنل مالک TEXRA':'پنل مدیریت TEXRA'));
 const tabs={
  overview:texraAdminCan('view_admin_panel'),
  notifications:isTexraOwner(currentUser),
  users:texraAdminCan('manage_users')||texraAdminCan('ban_users')||texraAdminCan('restrict_users'),
  conversations:texraAdminCan('lock_conversations'),
  reports:isTexraOwner(currentUser),
  verified:isTexraOwner(currentUser),
  'verified-users':isTexraOwner(currentUser),
  'system-messages':isTexraOwner(currentUser),
  'profile-views':isTexraOwner(currentUser),
  settings:isTexraOwner(currentUser)
 };
 document.querySelectorAll('[data-owner-tab]').forEach(b=>b.classList.toggle('hidden',tabs[b.dataset.ownerTab]!==true));
 document.querySelectorAll('[data-owner-view]').forEach(v=>v.classList.toggle('hidden',tabs[v.dataset.ownerView]!==true));
}
let ownerAdminTab='overview',ownerAdminUsersData=[];
const ownerTabTitles={notifications:'مرکز اعلان‌ها',overview:'وضعیت کلی برنامه',users:'مدیریت کاربران و مسدودسازی',conversations:'مدیریت گفتگوها',reports:'مدیریت گزارش‌ها',verified:'تأیید کانال‌ها','verified-users':'تیک آبی کاربران','system-messages':'ارسال پیام سیستمی','profile-views':'بازدیدکنندگان پروفایل',settings:'تنظیمات و قابلیت‌های TEXRA'};
async function ownerAdminCall(action,payload={}){const {data,error}=await client.functions.invoke('texra-owner-admin',{body:{action,...payload}});if(error)throw new Error(data?.error||error.message||'ارتباط با سرویس مدیریت برقرار نشد.');if(data?.error)throw new Error(data.error);return data||{}}
function ownerAdminStatus(message,isError=false){const el=$('ownerAdminStatus');if(el){el.textContent=message;el.classList.toggle('is-error',!!isError)}}
function ownerText(tag,text,cls){const el=document.createElement(tag);if(cls)el.className=cls;el.textContent=text??'';return el}
function ownerEmpty(area,message){area.replaceChildren(ownerText('p',message,'owner-admin-empty'))}
function ownerSetTab(tab){if(!ownerTabTitles[tab])return;const allowed=tab==='overview'?texraAdminCan('view_admin_panel'):tab==='users'?(texraAdminCan('manage_users')||texraAdminCan('ban_users')||texraAdminCan('restrict_users')):tab==='conversations'?texraAdminCan('lock_conversations'):isTexraOwner(currentUser);if(!allowed)return;ownerAdminTab=tab;document.querySelectorAll('[data-owner-tab]').forEach(b=>b.classList.toggle('active',b.dataset.ownerTab===tab));document.querySelectorAll('[data-owner-view]').forEach(v=>v.classList.toggle('active',v.dataset.ownerView===tab));$('ownerAdminSectionTitle').textContent=ownerTabTitles[tab];loadOwnerAdminTab(tab)}
async function loadOwnerNotifications(){
 const result=await ownerAdminCall('audit_log'),area=$('ownerAdminNotifications');area.replaceChildren();
 const labels={user_banned:'مسدودسازی حساب',user_unbanned:'رفع مسدودی حساب',user_warned:'ارسال اخطار به کاربر',user_messaging_restricted:'محدودیت ارسال پیام',user_messaging_restriction_lifted:'رفع محدودیت ارسال پیام',user_verified:'فعال‌سازی تیک آبی کاربر',user_unverified:'لغو تیک آبی کاربر',conversation_locked:'قفل گفتگو',conversation_unlocked:'بازکردن گفتگو',report_status_changed:'تغییر وضعیت گزارش',setting_changed:'تغییر تنظیمات',system_message_sent:'ارسال پیام سیستمی',channel_verified:'تأیید کانال',channel_unverified:'لغو تأیید کانال'};
 const important=new Set(Object.keys(labels));
 const items=(result.logs||[]).filter(item=>important.has(item.action)).slice(0,50);
 if(!items.length)return ownerEmpty(area,'هنوز اعلان مدیریتی مهمی ثبت نشده است.');
 items.forEach(item=>{const row=document.createElement('article');row.className='owner-admin-row';const actor=(item.actor_name||'مدیر TEXRA')+(item.actor_username?' · @'+item.actor_username:'');row.append(ownerText('b',labels[item.action]),ownerText('small','انجام‌دهنده: '+actor),ownerText('small',new Date(item.created_at).toLocaleString('fa-IR')));if(item.target_id)row.append(ownerText('small','شناسه مقصد: '+item.target_id));if(item.details?.reason)row.append(ownerText('small','دلیل: '+item.details.reason));area.append(row)});
}
async function loadOwnerOverview(){
 const d=await ownerAdminCall('overview');
 $('ownerUsersCount').textContent=d.users??'—';$('ownerChatsCount').textContent=d.conversations??'—';$('ownerMessagesCount').textContent=d.messages??'—';$('ownerReportsCount').textContent=d.open_reports??'—';$('ownerBansCount').textContent=d.banned_users??'—';$('ownerSystemStatus').textContent=d.database==='online'?'متصل و پاسخ‌گو':'نامشخص';$('ownerSystemChecked').textContent=d.checked_at?new Date(d.checked_at).toLocaleString('fa-IR'):'';
 const logs=await ownerAdminCall('audit_log'),area=$('ownerAdminAudit');area.replaceChildren();
 const labels={user_banned:'مسدودسازی حساب',user_unbanned:'رفع مسدودی حساب',user_warned:'ارسال اخطار به کاربر',user_messaging_restricted:'محدودیت ارسال پیام',user_messaging_restriction_lifted:'رفع محدودیت ارسال پیام',user_verified:'تأیید حساب کاربری',user_unverified:'لغو تأیید حساب کاربری',conversation_locked:'قفل گفتگو',conversation_unlocked:'بازکردن گفتگو',report_status_changed:'تغییر وضعیت گزارش',setting_changed:'تغییر تنظیمات',admin_view_overview:'مشاهده داشبورد مدیریتی',admin_view_users:'مشاهده فهرست کاربران',admin_view_conversations:'مشاهده فهرست گفتگوها',system_message_sent:'ارسال پیام سیستمی',channel_verified:'تأیید کانال',channel_unverified:'لغو تأیید کانال'};
 if(!logs.logs?.length)return ownerEmpty(area,'هنوز فعالیت مدیریتی ثبت نشده است.');
 logs.logs.slice(0,30).forEach(x=>{const row=document.createElement('article');row.className='owner-admin-row';const actor=(x.actor_name||'مدیر TEXRA')+(x.actor_username?' · @'+x.actor_username:'');const target=x.target_id?'شناسه مقصد: '+x.target_id:'';const reason=x.details?.reason?'دلیل: '+x.details.reason:'';row.append(ownerText('b',labels[x.action]||x.action),ownerText('small','انجام‌دهنده: '+actor),ownerText('small',new Date(x.created_at).toLocaleString('fa-IR')));if(target)row.append(ownerText('small',target));if(reason)row.append(ownerText('small',reason));area.append(row)});
}
function renderOwnerUsers(){const area=$('ownerAdminUsers');if(!area)return;const q=($('ownerUserSearch')?.value||'').trim().toLowerCase(),list=ownerAdminUsersData.filter(u=>[u.email,u.profile?.display_name,u.profile?.username,u.id].some(v=>String(v||'').toLowerCase().includes(q)));area.replaceChildren();if(!list.length)return ownerEmpty(area,'کاربری با این عبارت پیدا نشد.');list.forEach(u=>{const isBanned=!!u.banned_until&&Date.parse(u.banned_until)>Date.now();const row=document.createElement('article');row.className='owner-admin-row';const info=document.createElement('div');info.className='owner-admin-row-main';info.append(ownerText('b',u.profile?.display_name||'کاربر TEXRA'),ownerText('small',u.profile?.username?'@'+u.profile.username:u.email||'بدون ایمیل'),ownerText('small','شناسه: '+u.id),ownerText('span',u.is_owner?'مالک اصلی':isBanned?'مسدود تا '+new Date(u.banned_until).toLocaleString('fa-IR'):'فعال','owner-admin-state '+(u.is_owner?'owner':isBanned?'banned':'active')));row.append(info);const btn=ownerText('button',u.is_owner?'حساب مالک':isBanned?'رفع مسدودی':'مسدودسازی','owner-admin-action '+(isBanned?'secondary':'danger'));btn.type='button';btn.disabled=!!u.is_owner;btn.addEventListener('click',async()=>{if(u.is_owner)return;const ban=!isBanned,reason=ban?prompt('دلیل مسدودسازی این حساب را وارد کن:'):'';if(ban&&!reason?.trim())return;if(!confirm(ban?'این حساب در TEXRA مسدود شود؟':'مسدودی این حساب برداشته شود؟'))return;btn.disabled=true;try{await ownerAdminCall('set_ban',{user_id:u.id,ban,reason:reason||''});ownerAdminStatus(ban?'حساب با موفقیت مسدود شد.':'مسدودی حساب برداشته شد.');await loadOwnerAdminTab('users')}catch(e){ownerAdminStatus(e.message,true);btn.disabled=false}});row.append(btn);area.append(row)})}
async function loadOwnerUsers(){const d=await ownerAdminCall('list_users',{page:1,per_page:100});ownerAdminUsersData=d.users||[];renderOwnerUsers()}
async function loadOwnerSystemMessageUsers(){
 const select=$('ownerSystemMessageTarget');if(!select)return;
 const d=await ownerAdminCall('list_users',{page:1,per_page:100});
 const users=(d.users||[]).filter(u=>!u.is_owner||u.id===currentUser?.id);
 select.replaceChildren();
 const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent='انتخاب کاربر...';select.append(placeholder);
 users.forEach(u=>{
  const option=document.createElement('option');option.value=u.id;
  const name=u.profile?.display_name||u.profile?.username||'کاربر TEXRA';
  option.textContent=name+(u.profile?.username?' · @'+u.profile.username:'');
  select.append(option);
 });
}
$('ownerSystemMessageSend')?.addEventListener('click',async()=>{
 const targetId=$('ownerSystemMessageTarget')?.value||'';
 const message=$('ownerSystemMessageBody')?.value?.trim()||'';
 if(!targetId)return ownerAdminStatus('ابتدا گیرنده پیام را انتخاب کن.',true);
 if(!message)return ownerAdminStatus('متن پیام را وارد کن.',true);
 if(!confirm('این پیام از طرف «اعلان‌های TEXRA» برای کاربر انتخاب‌شده ارسال شود؟'))return;
 const button=$('ownerSystemMessageSend');button.disabled=true;
 try{
  await ownerAdminCall('send_system_message',{user_id:targetId,message});
  $('ownerSystemMessageBody').value='';
  ownerAdminStatus('پیام با موفقیت از طرف اعلان‌های TEXRA ارسال شد.');
 }catch(error){ownerAdminStatus(error.message,true)}
 finally{button.disabled=false}
});

let ownerVerifiedUsersData=[];
async function loadOwnerVerifiedUsers(){
 const d=await ownerAdminCall('list_verified_users');
 ownerVerifiedUsersData=d.users||[];
 ownerVerifiedUsersData.forEach(u=>{if(u.verified)texraVerifiedUserIds.add(u.id);else texraVerifiedUserIds.delete(u.id)});
 renderOwnerVerifiedUsers();
}
function renderOwnerVerifiedUsers(){
 const area=$('ownerAdminVerifiedUsers');if(!area)return;
 const q=($('ownerVerifiedUserSearch')?.value||'').trim().toLowerCase();
 const list=ownerVerifiedUsersData.filter(u=>[u.email,u.profile?.display_name,u.profile?.username,u.id].some(v=>String(v||'').toLowerCase().includes(q)));
 area.replaceChildren();
 if(!list.length)return ownerEmpty(area,q?'کاربری با این مشخصات پیدا نشد.':'هنوز حسابی ثبت نشده است.');
 list.forEach(u=>{
  const row=document.createElement('article');row.className='owner-admin-row';
  const info=document.createElement('div');info.className='owner-admin-row-main';
  info.append(
   ownerText('b',u.profile?.display_name||u.profile?.username||'کاربر TEXRA'),
   ownerText('small',u.profile?.username?'@'+u.profile.username:u.email||'بدون ایمیل'),
   ownerText('small','شناسه: '+u.id),
   ownerText('span',u.is_owner?'مالک اصلی':u.verified?'دارای تیک آبی':'بدون تیک آبی','owner-admin-state '+(u.verified?'active':''))
  );
  const btn=ownerText('button',u.is_owner?'تیک ثابت مالک':u.verified?'برداشتن تیک آبی':'فعال‌کردن تیک آبی','owner-admin-action '+(u.verified?'secondary':''));
  btn.type='button';btn.disabled=!!u.is_owner;
  btn.addEventListener('click',async()=>{
   if(u.is_owner)return;
   const next=!u.verified;
   if(!confirm(next?'تیک آبی برای این حساب فعال شود؟':'تیک آبی این حساب برداشته شود؟'))return;
   btn.disabled=true;
   try{
    const verificationResult=await ownerAdminCall('set_user_verified',{user_id:u.id,verified:next});
    const verificationNoticeSent=next&&verificationResult?.notice_sent===true;
    u.verified=next;
    if(next)texraVerifiedUserIds.add(u.id);else texraVerifiedUserIds.delete(u.id);
    chats.forEach(chat=>{if(chat.type==='personal'&&chat.otherUserId===u.id)chat.isVerified=next||isTexraSupportUsername(u.profile?.username)});
    renderChats();
    if(activeConversation()?.type==='personal'&&activeConversation()?.otherUserId===u.id)renderMessages();
    if(openedProfile?.user_id===u.id)$('profileVerified')?.classList.toggle('hidden',!next&&!isTexraSupportUsername(openedProfile.username));
    renderOwnerVerifiedUsers();
    ownerAdminStatus(next?(verificationNoticeSent?'تیک آبی فعال شد و پیام اطلاع‌رسانی ارسال شد.':'تیک آبی حساب فعال شد.'):'تیک آبی حساب برداشته شد.');
   }catch(e){ownerAdminStatus(e.message,true);btn.disabled=false}
  });
  row.append(info,btn);area.append(row);
 });
}

async function loadOwnerConversations(){const d=await ownerAdminCall('list_conversations'),area=$('ownerAdminConversations');area.replaceChildren();if(!d.conversations?.length)return ownerEmpty(area,'هنوز گفتگویی ثبت نشده است.');d.conversations.forEach(c=>{const row=document.createElement('article');row.className='owner-admin-row';const info=document.createElement('div');info.className='owner-admin-row-main';info.append(ownerText('b',c.title||c.username||({personal:'گفتگوی شخصی',group:'گروه',channel:'کانال'}[c.conversation_type]||'گفتگو')),ownerText('small','نوع: '+c.conversation_type+' · '+new Date(c.created_at).toLocaleDateString('fa-IR')),ownerText('small','شناسه: '+c.id),ownerText('span',c.control?.status==='locked'?'قفل مدیریتی فعال':'وضعیت عادی','owner-admin-state '+(c.control?.status==='locked'?'banned':'active')));const btn=ownerText('button',c.control?.status==='locked'?'بازکردن گفتگو':'قفل گفتگو','owner-admin-action '+(c.control?.status==='locked'?'secondary':'danger'));btn.type='button';btn.addEventListener('click',async()=>{const locked=c.control?.status!=='locked',reason=locked?(prompt('دلیل قفل‌کردن گفتگو:')||''):'';if(locked&&!reason.trim())return;if(!confirm(locked?'ارسال پیام در این گفتگو متوقف شود؟':'ارسال پیام در این گفتگو دوباره فعال شود؟'))return;btn.disabled=true;try{await ownerAdminCall('set_conversation_state',{conversation_id:c.id,locked,reason});ownerAdminStatus(locked?'گفتگو قفل شد.':'قفل گفتگو برداشته شد.');await loadOwnerAdminTab('conversations')}catch(e){ownerAdminStatus(e.message,true);btn.disabled=false}});row.append(info,btn);area.append(row)})}
function openOwnerReportedConversation(conversation){
 const content=$('utilityContent');
 const isChannel=conversation.conversation_type==='channel';
 $('utilityTitle').textContent=isChannel?'اطلاعات کانال':'اطلاعات گروه';
 $('utilitySubtitle').textContent='مشاهدهٔ مشخصات هدف گزارش‌شده';
 content.replaceChildren();
 const card=document.createElement('section');card.className='utility-record';
 if(conversation.avatar_url&&/^https:\/\//i.test(conversation.avatar_url)){
  const avatar=document.createElement('img');avatar.src=conversation.avatar_url;avatar.alt='تصویر '+(conversation.title||'گفتگو');avatar.style.cssText='width:76px;height:76px;border-radius:22px;object-fit:cover;display:block;margin:0 auto 12px';card.append(avatar);
 }
 const title=document.createElement('strong');title.textContent=conversation.title||'بدون عنوان';
 const description=document.createElement('p');description.textContent=conversation.description||'توضیحی ثبت نشده است.';
 const kind=document.createElement('small');kind.textContent=(isChannel?'کانال':'گروه')+' · '+(conversation.is_public?'عمومی':'خصوصی');
 card.append(title,description,kind);content.append(card);
 if(conversation.username){
  const username=document.createElement('article');username.className='utility-record';
  const label=document.createElement('strong');label.textContent='شناسه عمومی';
  const value=document.createElement('p');value.textContent='@'+conversation.username;
  username.append(label,value);content.append(username);
 }
 const idRow=document.createElement('article');idRow.className='utility-record';
 const idLabel=document.createElement('strong');idLabel.textContent='شناسه گفتگو';
 const idValue=document.createElement('small');idValue.textContent=conversation.id;
 idRow.append(idLabel,idValue);content.append(idRow);
 if(conversation.created_at){
  const dateRow=document.createElement('article');dateRow.className='utility-record';
  const dateLabel=document.createElement('strong');dateLabel.textContent='تاریخ ایجاد';
  const dateValue=document.createElement('small');dateValue.textContent=new Date(conversation.created_at).toLocaleString('fa-IR');
  dateRow.append(dateLabel,dateValue);content.append(dateRow);
 }
 $('utilityOverlay').classList.add('show');applyBottomNavVisibility();
}
async function loadOwnerReports(){
 const status=$('ownerReportFilter')?.value||'all';
 const d=await ownerAdminCall('list_reports',{status});
 const area=$('ownerAdminReports');
 area.replaceChildren();
 if(!d.reports?.length)return ownerEmpty(area,'گزارشی با این وضعیت ثبت نشده است.');
 const types={user:'کاربر',message:'پیام',conversation:'گروه / کانال / گفتگو'};
 const statusLabels={open:'باز',reviewing:'در حال بررسی',resolved:'رسیدگی‌شده',rejected:'ردشده'};
 const actionLabels={report_status_changed:'تغییر وضعیت گزارش',owner_view_reported_private_chat:'مشاهده تاریخچه گفت‌وگوی خصوصی توسط مالک اصلی'};
 d.reports.forEach(r=>{
  const row=document.createElement('article');
  row.className='owner-admin-row owner-admin-report';
  const info=document.createElement('div');
  info.className='owner-admin-row-main';
  info.append(
   ownerText('b','گزارش '+(types[r.target_type]||r.target_type)),
   ownerText('small','شناسه گزارش: '+r.id),
   ownerText('small','وضعیت فعلی: '+(statusLabels[r.status]||r.status)),
   ownerText('small',(()=>{
    const m=r.moderation_state||{type:'unknown'};
    if(m.type==='banned')return 'وضعیت حساب: مسدود'+(m.expires_at?' تا '+new Date(m.expires_at).toLocaleString('fa-IR'):' · دائمی')+' · دلیل: '+(m.reason||'ثبت نشده');
    if(m.type==='restricted')return 'وضعیت حساب: محدودیت ارسال پیام فعال'+(m.expires_at?' تا '+new Date(m.expires_at).toLocaleString('fa-IR'):' · دائمی')+' · دلیل: '+(m.reason||'ثبت نشده');
    if(m.type==='locked')return 'وضعیت گفتگو: ارسال پیام محدود شده · دلیل: '+(m.reason||'ثبت نشده');
    return m.type==='normal'?'وضعیت محدودیت: بدون محدودیت فعال':'وضعیت محدودیت: نامشخص';
   })()),
   ownerText('small','دلیل: '+r.reason),
   ownerText('small','توضیحات کامل: '+(r.details||'بدون توضیحات تکمیلی')),
   ownerText('small','شناسه هدف: '+r.target_id),
   ownerText('small','شناسه گزارش‌دهنده: '+r.reporter_id),
   ownerText('small','زمان ثبت: '+new Date(r.created_at).toLocaleString('fa-IR'))
  );
  if(r.reviewed_at)info.append(ownerText('small','آخرین رسیدگی: '+new Date(r.reviewed_at).toLocaleString('fa-IR')));
  if(r.reviewed_by)info.append(ownerText('small','شناسه مدیر رسیدگی‌کننده: '+r.reviewed_by));
  const controls=document.createElement('div');
  controls.className='owner-admin-report-controls';
  const sel=document.createElement('select');
  sel.setAttribute('aria-label','وضعیت گزارش');
  [['open','باز'],['reviewing','در حال بررسی'],['resolved','رسیدگی‌شده'],['rejected','ردشده']].forEach(([v,l])=>{
   const o=document.createElement('option');o.value=v;o.textContent=l;sel.append(o);
  });
  sel.value=r.status;
  const btn=ownerText('button','ذخیره وضعیت','owner-admin-action');
  btn.type='button';
  btn.addEventListener('click',async()=>{
   if(sel.value===r.status){ownerAdminStatus('وضعیت گزارش تغییری نکرده است.');return}
   btn.disabled=true;
   try{
    await ownerAdminCall('update_report',{report_id:r.id,status:sel.value});
    ownerAdminStatus('وضعیت گزارش ذخیره شد و سابقه رسیدگی ثبت شد.');
    await loadOwnerAdminTab('reports');
   }catch(e){ownerAdminStatus(e.message,true);btn.disabled=false}
  });
  const targetBtn=ownerText('button',r.target_type==='user'?'مشاهدهٔ کاربر':r.target_type==='conversation'?'مشاهدهٔ گروه / کانال':'مشاهدهٔ هدف','owner-admin-action secondary');
  targetBtn.type='button';
  targetBtn.disabled=!['user','conversation'].includes(r.target_type);
  const targetArea=document.createElement('div');
  targetArea.className='owner-admin-report-target';
  targetArea.hidden=true;
  let targetLoaded=false;

  const transcriptBtn=ownerText('button','مشاهدهٔ کل گفت‌وگوی خصوصی','owner-admin-action secondary');
  transcriptBtn.type='button';
  transcriptBtn.hidden=r.target_type!=='user';
  const transcriptArea=document.createElement('section');
  transcriptArea.className='owner-admin-report-transcript';
  transcriptArea.hidden=true;
  let transcriptLoaded=false;
  transcriptBtn.addEventListener('click',async()=>{
   transcriptArea.hidden=!transcriptArea.hidden;
   if(transcriptArea.hidden||transcriptLoaded)return;
   transcriptBtn.disabled=true;
   transcriptArea.replaceChildren(ownerText('small','در حال دریافت تاریخچهٔ کامل گفتگو...'));
   try{
    const allMessages=[];let offset=0;let total=0;let hasMore=true;let conversations=[];
    while(hasMore){
     const page=await ownerAdminCall('report_chat_transcript',{report_id:r.id,offset,limit:150});
     total=page.total||0;
     conversations=page.conversations||conversations;
     allMessages.push(...(page.messages||[]));
     hasMore=page.has_more===true;
     offset+=page.messages?.length||0;
     if(!page.messages?.length)break;
    }
    transcriptArea.replaceChildren();
    const intro=ownerText('small','نمایش فقط برای مالک اصلی · '+allMessages.length+' پیام از '+total+' پیام');
    intro.className='owner-admin-transcript-intro';
    transcriptArea.append(intro);
    if(!conversations.length||!allMessages.length){
     transcriptArea.append(ownerText('small','برای این دو حساب گفت‌وگوی خصوصی مشترک یا پیام قابل‌نمایشی پیدا نشد.'));
    }else{
     allMessages.forEach(message=>{
      const item=document.createElement('article');
      item.className='owner-admin-transcript-message'+(message.sender_id===r.reporter_id?' is-reporter':' is-reported');
      const meta=document.createElement('div');meta.className='owner-admin-transcript-meta';
      const sender=document.createElement('strong');sender.textContent=message.sender_name||'کاربر';
      const time=document.createElement('time');time.textContent=new Date(message.created_at).toLocaleString('fa-IR');
      meta.append(sender,time);item.append(meta);
      const body=document.createElement('p');
      body.textContent=message.is_deleted?'این پیام برای همه حذف شده است.':(message.body||'');
      if(message.is_deleted)body.className='is-deleted';
      if(body.textContent)item.append(body);
      if(message.media_name||message.message_type&&message.message_type!=='text'){
       const media=document.createElement('small');
       media.className='owner-admin-transcript-media';
       media.textContent=message.media_name||('پیوست · '+message.message_type)+(message.media_size?' · '+Math.round(message.media_size/1024)+' کیلوبایت':'');
       item.append(media);
      }
      if(message.edited_at&&!message.is_deleted)item.append(ownerText('small','ویرایش‌شده'));
      transcriptArea.append(item);
     });
    }
    transcriptLoaded=true;
   }catch(e){
    transcriptArea.replaceChildren(ownerText('small','دریافت تاریخچه ناموفق بود: '+e.message));
   }finally{transcriptBtn.disabled=false}
  });
  targetBtn.addEventListener('click',async()=>{
   targetBtn.disabled=true;
   const oldLabel=targetBtn.textContent;targetBtn.textContent='در حال باز کردن...';
   try{
    const result=await ownerAdminCall('report_target',{report_id:r.id});
    if(!result.target){ownerAdminStatus('هدف گزارش پیدا نشد؛ ممکن است حذف شده باشد.',true);return}
    // Close every management/report overlay before navigating to the actual destination.
    $('ownerAdminPanel')?.classList.remove('show');
    closeUtility();
    if(result.target_type==='user'){
     await openProfile(result.target.user_id);
    }else if(result.target_type==='conversation'){
     setMainScreen('chats');
     await loadConversations();
     const targetIndex=chats.findIndex(chat=>chat.id===result.target.id);
     if(targetIndex<0){
      ownerAdminStatus('این گروه یا کانال در فهرست گفتگوهای شما نیست؛ برای باز کردن صفحه گفتگو ابتدا باید عضو آن باشید.',true);
      return;
     }
     openChat(targetIndex);
    }else{
     ownerAdminStatus('نوع هدف گزارش پشتیبانی نمی‌شود.',true);
    }
   }catch(e){ownerAdminStatus('باز کردن هدف گزارش ناموفق بود: '+e.message,true)}
   finally{targetBtn.disabled=false;targetBtn.textContent=oldLabel}
  });
  const historyBtn=ownerText('button','سوابق رسیدگی','owner-admin-action secondary');
  historyBtn.type='button';
  const historyArea=document.createElement('div');
  historyArea.className='owner-admin-report-history';
  historyArea.hidden=true;
  let historyLoaded=false;
  historyBtn.addEventListener('click',async()=>{
   historyArea.hidden=!historyArea.hidden;
   if(historyArea.hidden||historyLoaded)return;
   historyBtn.disabled=true;
   historyArea.replaceChildren(ownerText('small','در حال دریافت سوابق...'));
   try{
    const history=await ownerAdminCall('report_history',{report_id:r.id});
    historyArea.replaceChildren();
    if(!history.history?.length){
     historyArea.append(ownerText('small','هنوز سابقهٔ تغییر وضعیت برای این گزارش ثبت نشده است.'));
    }else{
     history.history.forEach(item=>{
      const entry=document.createElement('div');entry.className='owner-admin-report-history-entry';
      entry.append(
       ownerText('b',actionLabels[item.action]||item.action),
       ownerText('small','مدیر: '+item.actor_id),
       ownerText('small','زمان: '+new Date(item.created_at).toLocaleString('fa-IR')),
       ownerText('small','جزئیات: '+JSON.stringify(item.details||{}))
      );
      historyArea.append(entry);
     });
    }
    historyLoaded=true;
   }catch(e){historyArea.replaceChildren(ownerText('small','دریافت سوابق ناموفق بود: '+e.message));}
   finally{historyBtn.disabled=false}
  });

  if(r.target_type==='user'){
   const moderationActions=document.createElement('div');
   moderationActions.className='owner-admin-moderation-controls';
   const runModeration=async(moderation,label,needsReason=false,needsDuration=false)=>{
    let reason='';
    if(needsReason){reason=prompt('دلیل '+label+' را وارد کن:')||'';if(reason.trim().length<2)return}
    let durationHours;
    if(needsDuration){
     const raw=prompt('مدت را به ساعت وارد کن:\n۱ = یک ساعت\n۲۴ = یک روز\n۱۶۸ = هفت روز\n۷۲۰ = سی روز\n۰ = دائمی','24');
     if(raw===null)return;
     durationHours=Number(String(raw).replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
     if(![0,1,24,168,720].includes(durationHours)){ownerAdminStatus('مدت واردشده معتبر نیست.',true);return}
    }
    if(!confirm('اقدام «'+label+'» برای این کاربر انجام شود؟'))return;
    const buttons=[...moderationActions.querySelectorAll('button')];buttons.forEach(x=>x.disabled=true);
    try{
     await ownerAdminCall('moderate_user',{user_id:r.target_id,moderation,reason,duration_hours:durationHours});
     ownerAdminStatus(label+' با موفقیت ثبت شد.');
     await loadOwnerAdminTab('reports');
    }catch(e){ownerAdminStatus(e.message,true);buttons.forEach(x=>x.disabled=false)}
   };
   const actions=[
    ['ارسال اخطار','warn',true,false,'secondary'],
    ['محدودیت ارسال پیام','restrict_messaging',true,true,'danger'],
    ['مسدودسازی حساب','ban',true,true,'danger'],
    ['رفع محدودیت پیام','lift_messaging',false,false,'secondary'],
    ['رفع مسدودی حساب','unban',false,false,'secondary']
   ];
   actions.forEach(([label,action,needsReason,needsDuration,style])=>{
    const actionButton=ownerText('button',label,'owner-admin-action '+style);
    actionButton.type='button';
    actionButton.addEventListener('click',()=>runModeration(action,label,needsReason,needsDuration));
    moderationActions.append(actionButton);
   });
   controls.append(moderationActions);
  }
  else if(r.target_type==='conversation'){
   const conversationActions=document.createElement('div');
   conversationActions.className='owner-admin-moderation-controls';
   const setConversationLock=async(locked)=>{
    const label=locked?'محدودسازی گفتگو':'رفع محدودیت گفتگو';
    let reason='';
    if(locked){reason=prompt('دلیل محدودسازی گروه یا کانال را وارد کن:')||'';if(reason.trim().length<2)return}
    if(!confirm('«'+label+'» انجام شود؟'))return;
    const buttons=[...conversationActions.querySelectorAll('button')];buttons.forEach(x=>x.disabled=true);
    try{
     await ownerAdminCall('set_conversation_state',{conversation_id:r.target_id,locked,reason});
     ownerAdminStatus(label+' با موفقیت ثبت شد.');
     await loadOwnerAdminTab('reports');
    }catch(e){ownerAdminStatus(e.message,true);buttons.forEach(x=>x.disabled=false)}
   };
   [['محدودسازی ارسال پیام',true,'danger'],['رفع محدودیت ارسال پیام',false,'secondary']].forEach(([label,locked,style])=>{
    const actionButton=ownerText('button',label,'owner-admin-action '+style);
    actionButton.type='button';
    actionButton.addEventListener('click',()=>setConversationLock(locked));
    conversationActions.append(actionButton);
   });
   controls.append(conversationActions);
  }
  controls.append(targetBtn,transcriptBtn,sel,btn,historyBtn);
  row.append(info,controls,targetArea,transcriptArea,historyArea);
  area.append(row);
 });
}async function loadOwnerSettings(){const d=await ownerAdminCall('list_settings'),area=$('ownerAdminSettings');area.replaceChildren();if(!d.settings?.length)return ownerEmpty(area,'تنظیمی ثبت نشده است.');d.settings.forEach(s=>{const row=document.createElement('article');row.className='owner-admin-row owner-admin-setting';const info=document.createElement('div');info.className='owner-admin-row-main';info.append(ownerText('b',s.description||s.key),ownerText('small',s.key));const label=document.createElement('label');label.className='owner-admin-switch';const input=document.createElement('input');input.type='checkbox';input.checked=s.value===true;input.setAttribute('aria-label',s.description||s.key);const slider=document.createElement('span');slider.className='owner-admin-switch-slider';label.append(input,slider);input.addEventListener('change',async()=>{input.disabled=true;try{await ownerAdminCall('update_setting',{key:s.key,value:input.checked});ownerAdminStatus('تنظیم ذخیره شد.')}catch(e){input.checked=!input.checked;ownerAdminStatus(e.message,true)}finally{input.disabled=false}});row.append(info,label);area.append(row)})}
async function loadOwnerVerifiedChannels(){
 const d=await ownerAdminCall('list_verified_channels'),area=$('ownerAdminVerifiedChannels');
 ownerVerifiedChannelsData=d.channels||[];
 renderOwnerVerifiedChannels();
}
let ownerVerifiedChannelsData=[];
function renderOwnerVerifiedChannels(){
 const area=$('ownerAdminVerifiedChannels');if(!area)return;
 const q=($('ownerVerifiedChannelSearch')?.value||'').trim().toLowerCase();
 const list=ownerVerifiedChannelsData.filter(c=>[c.title,c.username,c.id].some(v=>String(v||'').toLowerCase().includes(q)));
 area.replaceChildren();
 if(!list.length)return ownerEmpty(area,q?'کانالی با این مشخصات پیدا نشد.':'هنوز کانالی ثبت نشده است.');
 list.forEach(c=>{
  const row=document.createElement('article');row.className='owner-admin-row';
  const info=document.createElement('div');info.className='owner-admin-row-main';
  info.append(ownerText('b',c.title||'کانال بدون نام'),ownerText('small',c.username?'@'+c.username:'بدون آیدی عمومی'),ownerText('small','شناسه: '+c.id),ownerText('span',c.verified?'دارای تیک آبی':'بدون تیک آبی','owner-admin-state '+(c.verified?'active':'banned')));
  const btn=ownerText('button',c.verified?'برداشتن تیک آبی':'فعال‌کردن تیک آبی','owner-admin-action '+(c.verified?'secondary':''));
  btn.type='button';
  btn.addEventListener('click',async()=>{
   const next=!c.verified;
   if(!confirm(next?'تیک آبی برای این کانال فعال شود؟':'تیک آبی این کانال برداشته شود؟'))return;
   btn.disabled=true;
   try{await ownerAdminCall('set_channel_verified',{conversation_id:c.id,verified:next});c.verified=next;const localChat=chats.find(chat=>chat.id===c.id);if(localChat)localChat.isChannelVerified=next;renderChats();if(activeConversation()?.id===c.id)renderMessages();renderOwnerVerifiedChannels();ownerAdminStatus(next?'تیک آبی کانال فعال شد.':'تیک آبی کانال برداشته شد.')}
   catch(e){ownerAdminStatus(e.message,true);btn.disabled=false}
  });
  row.append(info,btn);area.append(row);
 });
}
async function loadOwnerProfileViews(){
 const area=$('ownerProfileViews');if(!area)return;
 const {data:views,error}=await client.from('texra_profile_views').select('viewer_id,viewed_at').eq('profile_owner_id',currentUser.id).order('viewed_at',{ascending:false}).limit(100);
 if(error)throw new Error('دریافت بازدیدکنندگان ناموفق بود: '+error.message);
 area.replaceChildren();
 if(!views?.length){ownerEmpty(area,'هنوز بازدید ثبت‌شده‌ای وجود ندارد.');return}
 const ids=[...new Set(views.map(v=>v.viewer_id))];
 const {data:profiles,error:profileError}=await client.from('texra_profiles').select('user_id,display_name,username,avatar_url').in('user_id',ids);
 if(profileError)throw new Error('دریافت مشخصات بازدیدکنندگان ناموفق بود: '+profileError.message);
 const byId=new Map((profiles||[]).map(p=>[p.user_id,p]));
 views.forEach(v=>{
  const p=byId.get(v.viewer_id)||{};
  const row=document.createElement('article');row.className='owner-admin-row';
  const info=document.createElement('div');info.className='owner-admin-row-main';
  info.append(ownerText('b',p.display_name||'کاربر TEXRA'),ownerText('small',p.username?'@'+p.username:(p.display_name||'کاربر TEXRA')),ownerText('small','زمان بازدید: '+new Date(v.viewed_at).toLocaleString('fa-IR')));
  row.append(info);area.append(row);
 });
}
async function loadOwnerAdminTab(tab){if(!isTexraOwner(currentUser))return;ownerAdminStatus('در حال دریافت اطلاعات...');$('ownerAdminRefresh').disabled=true;try{if(tab==='notifications')await loadOwnerNotifications();else if(tab==='overview')await loadOwnerOverview();else if(tab==='users')await loadOwnerUsers();else if(tab==='conversations')await loadOwnerConversations();else if(tab==='reports')await loadOwnerReports();else if(tab==='verified')await loadOwnerVerifiedChannels();else if(tab==='verified-users')await loadOwnerVerifiedUsers();else if(tab==='system-messages')await loadOwnerSystemMessageUsers();else if(tab==='profile-views')await loadOwnerProfileViews();else if(tab==='settings')await loadOwnerSettings();ownerAdminStatus('اطلاعات با موفقیت به‌روزرسانی شد.')}catch(e){ownerAdminStatus(e.message,true)}finally{$('ownerAdminRefresh').disabled=false}}
$('ownerAdminBtn')?.addEventListener('click',()=>{if(!texraIsAdmin)return;applyTexraAdminUiAccess();$('ownerAdminPanel').classList.add('show');ownerSetTab('overview')});
$('ownerAdminClose')?.addEventListener('click',()=>$('ownerAdminPanel').classList.remove('show'));
$('ownerAdminPanel')?.addEventListener('click',e=>{if(e.target===$('ownerAdminPanel'))$('ownerAdminPanel').classList.remove('show')});
$('ownerAdminRefresh')?.addEventListener('click',()=>loadOwnerAdminTab(ownerAdminTab));
document.querySelectorAll('[data-owner-tab]').forEach(b=>b.addEventListener('click',()=>ownerSetTab(b.dataset.ownerTab)));
$('ownerUserSearch')?.addEventListener('input',renderOwnerUsers);
$('ownerVerifiedUserSearch')?.addEventListener('input',renderOwnerVerifiedUsers);
$('ownerVerifiedChannelSearch')?.addEventListener('input',renderOwnerVerifiedChannels);
$('ownerReportFilter')?.addEventListener('change',()=>loadOwnerAdminTab('reports'));

client.auth.onAuthStateChange((event,session)=>{if(session?.user){$('loginPage').classList.add('hidden');setTimeout(()=>showDashboard(session.user),0)}else if(event==='SIGNED_OUT'){$('app').classList.add('hidden');$('loginPage').classList.remove('hidden');applyBottomNavVisibility()}});
async function checkSession(){try{const {data,error}=await client.auth.getSession();if(error)throw error;if(data.session){await showDashboard(data.session.user)}else if(!currentUser&&document.body.dataset.loaded!=='yes'){$('app').classList.add('hidden');$('loginPage').classList.remove('hidden');applyBottomNavVisibility()}}catch(error){console.warn('TEXRA session check:',error);if(currentUser||document.body.dataset.loaded==='yes'){return}$('app').classList.add('hidden');$('loginPage').classList.remove('hidden');applyBottomNavVisibility();showLogin('برای ادامه، دوباره وضعیت ورود را بررسی کن.')}finally{document.documentElement.classList.remove('texra-session-checking')}}
checkSession();
$('searchInput').addEventListener('input',()=>{renderChats();const q=$('searchInput').value.trim();if(q.length>=2)searchTexraPublicEntities(q)});
document.querySelectorAll('.tabs button').forEach(button=>button.addEventListener('click',()=>{currentFilter=button.dataset.filter;document.querySelectorAll('.tabs button').forEach(b=>b.classList.toggle('active',b===button));renderChats()}));
function updatePendingUpload(upload){
 if(upload.cancelled)return;
 const bubble=$('messages')?.querySelector('[data-upload-id="'+upload.id+'"]');
 if(!bubble)return;
 const status=bubble.querySelector('.texra-upload-status'),fill=bubble.querySelector('.texra-upload-track i');
 if(status)status.textContent=upload.progress>=100?'در حال ثبت پیام...':'در حال بارگذاری '+upload.progress+'٪';
 if(fill)fill.style.width=upload.progress+'%';
}
function cancelPendingUpload(id){
 const upload=pendingUploads.get(id);if(!upload||upload.cancelled)return;
 upload.cancelled=true;
 if(upload.xhr&&upload.xhr.readyState!==4)upload.xhr.abort();
 pendingUploads.delete(id);
 $('messages')?.querySelector('[data-upload-id="'+id+'"]')?.remove();
 if(upload.storageUploaded&&upload.path)client.storage.from(upload.bucket).remove([upload.path]).catch(()=>{});
}
function uploadWithProgress(upload){
 return new Promise(async(resolve,reject)=>{
  try{
   const {data,error}=await client.auth.getSession();
   if(error)throw error;
   if(upload.cancelled)return reject(new DOMException('Upload cancelled','AbortError'));
   const token=data.session?.access_token;if(!token)throw new Error('نشست ورود معتبر نیست؛ دوباره وارد حساب شو.');
   const encodedPath=upload.path.split('/').map(encodeURIComponent).join('/');
   const xhr=new XMLHttpRequest();upload.xhr=xhr;
   xhr.open('POST',SUPABASE_URL+'/storage/v1/object/'+encodeURIComponent(upload.bucket)+'/'+encodedPath,true);
   xhr.setRequestHeader('Authorization','Bearer '+token);
   xhr.setRequestHeader('apikey',SUPABASE_KEY);
   xhr.setRequestHeader('Content-Type',upload.file.type||'application/octet-stream');
   xhr.setRequestHeader('x-upsert','false');
   xhr.setRequestHeader('cache-control','3600');
   xhr.upload.addEventListener('progress',event=>{
    if(!event.lengthComputable||upload.cancelled)return;
    upload.progress=Math.min(99,Math.round(event.loaded/event.total*100));updatePendingUpload(upload);
   });
   xhr.addEventListener('load',()=>{
    if(xhr.status>=200&&xhr.status<300){upload.progress=100;upload.storageUploaded=true;updatePendingUpload(upload);resolve(true)}
    else{let message='بارگذاری فایل ناموفق بود.';try{message=JSON.parse(xhr.responseText).message||message}catch(e){}reject(new Error(message))}
   });
   xhr.addEventListener('error',()=>reject(new Error('ارتباط هنگام بارگذاری قطع شد.')));
   xhr.addEventListener('abort',()=>reject(new DOMException('Upload cancelled','AbortError')));
   xhr.send(upload.file);
  }catch(error){reject(error)}
 });
}
async function sendAttachment(file,voiceOptions=null){
 const chat=activeConversation();if(!chat||!file)return;if(chat.type==='personal'&&blockedUserIds.has(String(chat.otherUserId||'')))return;
 if(file.size>15*1024*1024)return alert('حداکثر حجم فایل ۱۵ مگابایت است.');
 const status=$('messageInput');status.placeholder='در حال بارگذاری فایل...';
 const ext=(file.name.split('.').pop()||'bin').toLowerCase().replace(/[^a-z0-9]/g,'')||'bin';
 const bucket=voiceOptions?'texra-voice':'texra-private-media';
 const path=currentUser.id+'/'+chat.id+'/'+Date.now()+'-'+crypto.randomUUID()+'.'+ext;
 const upload={id:crypto.randomUUID(),conversationId:chat.id,file,bucket,path,progress:0,xhr:null,cancelled:false,storageUploaded:false,isVoice:!!voiceOptions};
 pendingUploads.set(upload.id,upload);
 if(activeConversation()?.id===chat.id)renderMessages();
 try{
  await uploadWithProgress(upload);
  if(upload.cancelled)return;
  const type=file.type.startsWith('image/')?'image':file.type.startsWith('video/')?'video':file.type.startsWith('audio/')?'audio':'file';
  const {data:inserted,error}=await client.from('messages').insert({conversation_id:chat.id,sender_id:currentUser.id,body:file.name,message_type:type,media_url:path,media_name:file.name,media_mime_type:file.type||null,media_size:file.size,...(voiceOptions?{voice_expiry_seconds:voiceOptions.expirySeconds,voice_once:voiceOptions.once}: {})}).select('id').single();
  if(error)throw error;
  if(upload.cancelled){
   if(inserted?.id)await client.from('messages').delete().eq('id',inserted.id).eq('sender_id',currentUser.id);
   await client.storage.from(bucket).remove([path]);
   return;
  }
  pendingUploads.delete(upload.id);
  messageToAnimateId=inserted?.id||null;
  await loadMessages(chat.id);
 }catch(e){
  if(!upload.cancelled&&e?.name!=='AbortError')alert('ارسال فایل ناموفق بود: '+e.message);
  if(upload.storageUploaded)await client.storage.from(bucket).remove([path]).catch(()=>{});
 }finally{
  pendingUploads.delete(upload.id);
  if(activeConversation()?.id===chat.id)renderMessages();
  status.placeholder='پیام خود را بنویسید...';$('attachmentInput').value='';
 }
}
$('attachmentInput').addEventListener('change',e=>{const file=e.target.files?.[0];if(file)sendAttachment(file)});
function resizeMessageInput(){
 const input=$('messageInput'),form=$('messageForm');if(!input||!form)return;
 input.style.height='24px';input.style.height=Math.min(input.scrollHeight,120)+'px';
 input.style.overflowY=input.scrollHeight>120?'auto':'hidden';
 form.classList.toggle('has-text',!!input.value.trim());
}
// Keyboard sizing is handled by the browser's resizes-content viewport; do not reposition the app using visualViewport.offsetTop.
$('messageInput').addEventListener('input',()=>{
 resizeMessageInput();updateOwnTypingFromInput();
 if(activeChatId){try{localStorage.setItem('texra-draft-'+String(currentUser?.id||'guest')+'-'+String(activeChatId),$('messageInput').value)}catch(e){}}
});
$('messageInput').addEventListener('keydown',event=>{
 if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();$('messageForm').requestSubmit()}
});
function setTexraMediaKeyboard(open){const menu=$('emojiMenu'),form=$('messageForm'),conversation=form?.closest('.conversation');if(menu&&form&&menu.parentElement===form)form.insertAdjacentElement('afterend',menu);menu?.classList.toggle('open',!!open);conversation?.classList.toggle('media-keyboard-open',!!open);form?.classList.toggle('media-keyboard-open',!!open);if(open){$('attachMenu')?.classList.remove('open');$('messageInput')?.blur();}}
function closeTexraAttachMenu(){
 $('attachMenu')?.classList.remove('open');
 document.body.classList.remove('texra-attach-open');
 $('attachBtn')?.setAttribute('aria-expanded','false');
}
$('attachBtn').addEventListener('click',event=>{
 event.stopPropagation();setTexraMediaKeyboard(false);
 const menu=$('attachMenu'),opening=!menu.classList.contains('open');
 closeTexraAttachMenu();
 if(opening){menu.classList.add('open');document.body.classList.add('texra-attach-open');$('attachBtn').setAttribute('aria-expanded','true');}
});
document.querySelectorAll('[data-attach]').forEach(button=>button.addEventListener('click',()=>{
 const kind=button.dataset.attach;closeTexraAttachMenu();
 if(kind==='location'){
  const chat=activeConversation();if(!chat)return alert('اول یک گفتگو را باز کن.');
  if(!navigator.geolocation)return alert('موقعیت‌یابی در این مرورگر پشتیبانی نمی‌شود.');
  if(!confirm('موقعیت فعلی‌ات برای طرف مقابل ارسال شود؟'))return;
  navigator.geolocation.getCurrentPosition(async pos=>{
   const url='https://maps.google.com/?q='+pos.coords.latitude+','+pos.coords.longitude;
   const {error}=await client.from('messages').insert({conversation_id:chat.id,sender_id:currentUser.id,body:'📍 موقعیت مکانی\n'+url});
   if(error)alert('ارسال موقعیت ناموفق بود: '+error.message);else await loadMessages(chat.id);
  },err=>alert('دریافت موقعیت انجام نشد: '+err.message),{enableHighAccuracy:true,timeout:12000});
  return;
 }
 $('attachmentInput').accept=kind==='image'?'image/*':'image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.zip,.txt';
 $('attachmentInput').click();
}));
const TEXRA_EMOJI_SETS={
 recent:['😀','😂','🥹','😍','😘','😊','😉','❤️','🔥','👍','🙏','🎉','😎','🤔','😭','💙','✨','🌹','🥰','😅'],
 smileys:['😀','😃','😄','😁','😆','😅','😂','🤣','🥲','🥹','☺️','😊','😇','🙂','🙃','😉','😌','😍','🥰','😘','😗','😙','😚','😋','😛','😜','🤪','😝','🤑','🤗','🤭','🫢','🫣','🤫','🤔','🫡','🤐','🤨','😐','😑','😶','😏','😒','🙄','😬','😮‍💨','🤥','😌','😔','😪','🤤','😴','😷','🤒','🤕','🤢','🤮','🥵','🥶','🥴','😵','🤯','🤠','🥳','🥸','😎','🤓','🧐','😕','🫤','😟','🙁','☹️','😮','😯','😲','😳','🥺','😦','😧','😨','😰','😥','😢','😭','😱','😖','😣','😞','😓','😩','😫','🥱','😤','😡','😠','🤬','😈','👿','💀','☠️','💩','🤡','👻','👽','🤖'],
 people:['👋','🤚','🖐️','✋','🖖','👌','🤌','🤏','✌️','🤞','🫰','🤟','🤘','🤙','👈','👉','👆','👇','☝️','👍','👎','✊','👊','🤛','🤜','👏','🙌','🫶','👐','🤲','🙏','✍️','💅','🤳','💪','🦾','🦿','🦵','🦶','👂','🦻','👃','🧠','👀','👁️','👅','👄','🫦','❤️','🧡','💛','💚','💙','💜','🖤','🤍','🤎','💔','❣️','💕','💞','💓','💗','💖','💘','💝'],
 animals:['🐶','🐱','🐭','🐹','🐰','🦊','🐻','🐼','🐻‍❄️','🐨','🐯','🦁','🐮','🐷','🐸','🐵','🙈','🙉','🙊','🐔','🐧','🐦','🐤','🦆','🦅','🦉','🦇','🐺','🐗','🐴','🦄','🐝','🪱','🦋','🐌','🐞','🐜','🪲','🕷️','🦂','🐢','🐍','🦎','🦖','🦕','🐙','🦑','🦐','🦀','🐠','🐟','🐬','🐳','🦈','🐊','🐅','🐆','🦓','🦍','🦧','🐘','🦛','🦏','🐪','🐫','🦒','🦘','🐃','🐄','🐎','🐖','🐏','🐑','🦙','🐐','🦌','🐕','🐈','🐓','🦃','🦚','🦜','🦢','🦩','🕊️','🐇','🦝','🦨','🦡','🦦','🦥','🐁','🐀','🐿️','🦔','🌵','🎄','🌲','🌳','🌴','🌱','🌿','☘️','🍀','🍁','🍂','🍃','🌾','🌺','🌻','🌹','🥀','🌷','🌼','🌸','💐'],
 food:['🍇','🍈','🍉','🍊','🍋','🍌','🍍','🥭','🍎','🍏','🍐','🍑','🍒','🍓','🫐','🥝','🍅','🫒','🥥','🥑','🍆','🥔','🥕','🌽','🌶️','🫑','🥒','🥬','🥦','🧄','🧅','🍄','🥜','🫘','🌰','🍞','🥐','🥖','🫓','🥨','🥯','🥞','🧇','🧀','🍖','🍗','🥩','🥓','🍔','🍟','🍕','🌭','🥪','🌮','🌯','🫔','🥙','🧆','🥚','🍳','🥘','🍲','🫕','🥣','🥗','🍿','🧈','🧂','🥫','🍱','🍘','🍙','🍚','🍛','🍜','🍝','🍠','🍢','🍣','🍤','🍥','🥮','🍡','🥟','🥠','🥡','🦪','🍦','🍧','🍨','🍩','🍪','🎂','🍰','🧁','🥧','🍫','🍬','🍭','🍮','🍯','🍼','🥛','☕','🫖','🍵','🍶','🍺','🥤','🧋','🧃'],
 activities:['⚽','🏀','🏈','⚾','🥎','🎾','🏐','🏉','🥏','🎱','🪀','🏓','🏸','🏒','🏑','🥍','🏏','🪃','🥅','⛳','🪁','🏹','🎣','🤿','🥊','🥋','🎽','🛹','🛼','🛷','⛸️','🥌','🎿','⛷️','🏂','🪂','🏋️','🤼','🤸','⛹️','🤺','🤾','🏌️','🏇','🧘','🏄','🏊','🤽','🚣','🧗','🚵','🚴','🏆','🥇','🥈','🥉','🏅','🎖️','🎗️','🎫','🎟️','🎪','🤹','🎭','🩰','🎨','🎬','🎤','🎧','🎼','🎹','🥁','🪘','🎷','🎺','🪗','🎸','🪕','🎻','🪈','🎲','♟️','🎯','🎳','🎮','🕹️','🧩'],
 travel:['🚗','🚕','🚙','🚌','🚎','🏎️','🚓','🚑','🚒','🚐','🛻','🚚','🚛','🚜','🛵','🏍️','🛺','🚲','🛴','🛹','🛞','🚨','🚔','🚍','🚘','🚖','🚡','🚠','🚟','🚃','🚋','🚞','🚝','🚄','🚅','🚈','🚂','✈️','🛫','🛬','🛩️','💺','🚁','🚟','🚀','🛸','🚢','⛵','🛶','🚤','🛥️','🛳️','⛴️','⚓','🗺️','🗽','🗼','🏰','🏯','🏟️','🎡','🎢','🎠','🏖️','🏝️','🏜️','🌋','⛰️','🏔️','🗻','🏕️','⛺','🏠','🏡','🏢','🏙️','🌃','🌆','🌇','🌉','🌌'],
 objects:['⌚','📱','💻','⌨️','🖥️','🖨️','🖱️','🖲️','💽','💾','💿','📀','📷','📸','📹','🎥','📽️','🎞️','📞','☎️','📟','📠','🔋','🪫','🔌','💡','🔦','🕯️','🪔','🧯','🛢️','💸','💵','💴','💶','💷','🪙','💰','💳','🧾','💎','⚖️','🪜','🧰','🪛','🔧','🔨','⚒️','🛠️','⛏️','🪚','🔩','⚙️','🪤','🧲','🔫','💣','🧨','🪓','🗡️','⚔️','🛡️','🚬','⚰️','⚱️','🏺','🔮','📿','🧿','💈','⚗️','🔭','🔬','🕳️','🩹','🩺','💊','💉','🩸','🧬','🦠','🧫','🧪','🌡️','🧹','🧺','🧻','🪣','🧼','🪥','🧽','🧴','🛎️','🔑','🗝️','🚪','🪑','🛏️','🛋️','🪞','🪟','🛒','🎁','🎈','🎀','🎊','🎉','📦','📫','📮','📚','📖','📝','✏️','🖊️','📌','📍','📎','🖇️','📐','📏','🗂️','📅','📆','🗒️','📋','📁','📂','🗃️','🗄️','🗑️'],
 symbols:['❤️','🧡','💛','💚','💙','💜','🖤','🤍','🤎','💔','❣️','💕','💞','💓','💗','💖','💘','💝','💟','☮️','✝️','☪️','🕉️','☸️','✡️','🔯','🕎','☯️','☦️','🛐','⛎','♈','♉','♊','♋','♌','♍','♎','♏','♐','♑','♒','♓','🆔','⚛️','🉑','☢️','☣️','📴','📳','🈶','🈚','🈸','🈺','🈷️','✴️','🆚','💮','🉐','㊙️','㊗️','🈴','🈵','🈹','🈲','🅰️','🅱️','🆎','🆑','🅾️','🆘','❌','⭕','🚫','💯','💢','♨️','🚷','🚯','🚳','🚱','🔞','📵','🚭','❗','❓','‼️','⁉️','🔅','🔆','〽️','⚠️','🚸','🔱','⚜️','🔰','♻️','✅','☑️','✔️','❎','➕','➖','➗','✖️','♾️','💲','💱','™️','©️','®️','🔚','🔙','🔛','🔝','🔜']
};
let texraRecentEmojis=[];
function renderTexraEmojis(){
 const grid=$('texraEmojiGrid'),search=$('texraEmojiSearch');if(!grid)return;
 const active=document.querySelector('[data-emoji-category].active')?.dataset.emojiCategory||'recent';
 const term=(search?.value||'').trim();
 let list=active==='recent'?(texraRecentEmojis.length?texraRecentEmojis:TEXRA_EMOJI_SETS.recent):(TEXRA_EMOJI_SETS[active]||[]);
 if(term){
  const words={
   'خنده':['😀','😃','😄','😁','😆','😅','😂','🤣','🥲','🥹','😹'],'خوشحال':['😀','😃','😄','😊','🥰','😍','🥳'],
   'عشق':['❤️','🧡','💛','💚','💙','💜','💕','💞','💓','💗','💖','💘','💝','🥰','😍','😘'],
   'قلب':['❤️','🧡','💛','💚','💙','💜','🖤','🤍','🤎','💔','💕','💞','💓','💗','💖'],
   'گریه':['😢','😭','🥹','😿'],'ناراحت':['😔','🙁','☹️','😢','😭','😞','🥺'],'عصبانی':['😡','😠','🤬','👿'],
   'بوس':['😘','😗','😙','😚','💋'],'خواب':['😴','🥱','😪'],'آتش':['🔥'],'گل':['🌹','🌷','🌻','🌺','🌸','💐'],
   'حیوان':['🐶','🐱','🐻','🐼','🦊','🐸','🦁','🐯'],'سگ':['🐶','🐕'],'گربه':['🐱','🐈','😺','😸','😹'],
   'غذا':['🍕','🍔','🍟','🍎','🍉','🍓','🍰','🍦'],'قهوه':['☕'],'ماشین':['🚗','🚕','🚙'],
   'هواپیما':['✈️','🛫','🛬'],'موسیقی':['🎵','🎶','🎧','🎤','🎸'],'بازی':['🎮','🕹️','🎲'],
   'مبارک':['🎉','🎊','🎂','🎁'],'تایید':['👍','👌','✅','☑️','✔️'],'نه':['👎','❌','🙅'],
   'دست':['👋','👏','🙏','👍','👎','🤝','🫶'],'پول':['💵','💶','💷','💴','💰','💳']
  };
  const key=term.toLocaleLowerCase('fa');
  const all=[...new Set(Object.values(TEXRA_EMOJI_SETS).flat())];
  const matched=Object.entries(words).filter(([name])=>name.includes(key)||key.includes(name)).flatMap(([,items])=>items);
  list=term.length<=3?all.filter(e=>e.includes(term)):([...new Set(matched)].length?[...new Set(matched)]:all.filter(e=>e.includes(term)));
 }
 grid.replaceChildren();
 list.forEach(emoji=>{
   const b=document.createElement('button');b.type='button';b.dataset.emoji=emoji;b.setAttribute('aria-label',emoji);
   const codepoints=Array.from(emoji).map(ch=>ch.codePointAt(0)).filter(cp=>cp!==0xfe0f).map(cp=>cp.toString(16).padStart(4,'0'));
   const img=document.createElement('img');img.className='texra-emoji-art';img.alt='';img.draggable=false;img.loading='lazy';img.decoding='async';
   const emojiFile='emoji_u'+codepoints.join('_')+'.svg';
   img.src='https://raw.githubusercontent.com/googlefonts/noto-emoji/main/2D/svg/'+emojiFile;
   img.onerror=()=>{if(!img.dataset.rawFallback){img.dataset.rawFallback='1';img.src='https://cdn.jsdelivr.net/gh/googlefonts/noto-emoji@main/2D/svg/'+emojiFile;return;}img.remove();b.textContent=emoji;b.classList.add('emoji-native-fallback')};
   b.append(img);grid.append(b);
  });
}
$('emojiBtn').addEventListener('click',event=>{
 event.stopPropagation();const open=!$('emojiMenu').classList.contains('open');setTexraMediaKeyboard(open);
 if(open)renderTexraEmojis();
});
$('messageInput').addEventListener('focus',()=>setTexraMediaKeyboard(false));
$('emojiMenu').addEventListener('click',event=>{
 const tab=event.target.closest('[data-media-tab]');
 if(tab){document.querySelectorAll('[data-media-tab]').forEach(b=>{b.classList.toggle('active',b===tab);b.setAttribute('aria-selected',b===tab?'true':'false')});document.querySelectorAll('[data-media-pane]').forEach(p=>p.classList.toggle('active',p.dataset.mediaPane===tab.dataset.mediaTab));return}
 const category=event.target.closest('[data-emoji-category]');
 if(category){document.querySelectorAll('[data-emoji-category]').forEach(b=>b.classList.toggle('active',b===category));renderTexraEmojis();return}
 const button=event.target.closest('[data-emoji]');if(!button)return;
 const input=$('messageInput'),start=input.selectionStart,end=input.selectionEnd,emoji=button.dataset.emoji;
 input.setRangeText(emoji,start,end,'end');if(!$('emojiMenu').classList.contains('open'))input.focus();resizeMessageInput();
 texraRecentEmojis=[emoji,...texraRecentEmojis.filter(e=>e!==emoji)].slice(0,30);
});
$('texraEmojiSearch')?.addEventListener('input',renderTexraEmojis);

// TEXRA sticker packs: stored locally in IndexedDB on this browser/device.
const TEXRA_STICKER_DB='texra-sticker-library-v1';
let texraStickerDb=null,texraStickerRecords=[],texraActiveStickerPack='default';
let texraStickerObjectUrls=[];
function openTexraStickerDb(){
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open(TEXRA_STICKER_DB,1);
  request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains('items'))db.createObjectStore('items',{keyPath:'id'})};
  request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
 });
}
function texraStickerTx(mode,work){
 return new Promise((resolve,reject)=>{
  const tx=texraStickerDb.transaction('items',mode),store=tx.objectStore('items');
  let result;try{result=work(store)}catch(error){reject(error);return}
  tx.oncomplete=()=>resolve(result?.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('ذخیره‌سازی ناموفق بود.'));
 });
}
async function loadTexraStickerLibrary(){
 try{
  texraStickerDb=await openTexraStickerDb();
  const all=await new Promise((resolve,reject)=>{const tx=texraStickerDb.transaction('items','readonly'),req=tx.objectStore('items').getAll();req.onsuccess=()=>resolve(req.result||[]);req.onerror=()=>reject(req.error)});
  if(!all.some(x=>x.id==='default'&&x.kind==='pack'))await texraStickerTx('readwrite',s=>s.put({id:'default',kind:'pack',name:'استیکرهای من',createdAt:Date.now()}));
  texraStickerRecords=all.filter(x=>x.kind==='pack'||x.kind==='sticker');
  if(!texraStickerRecords.some(x=>x.id==='default'))texraStickerRecords.push({id:'default',kind:'pack',name:'استیکرهای من'});
  renderTexraStickerPacks();
 }catch(error){console.error('TEXRA sticker library:',error);$('texraStickerGrid').textContent='ذخیره‌سازی استیکر در این مرورگر در دسترس نیست.'}
}
function renderTexraStickerPacks(){
 const nav=$('texraStickerPacks'),grid=$('texraStickerGrid');if(!nav||!grid)return;
 texraStickerObjectUrls.forEach(URL.revokeObjectURL);texraStickerObjectUrls=[];
 const packs=texraStickerRecords.filter(x=>x.kind==='pack').sort((a,b)=>(a.createdAt||0)-(b.createdAt||0));
 if(!packs.some(x=>x.id===texraActiveStickerPack))texraActiveStickerPack=packs[0]?.id||'default';
 nav.replaceChildren();
 packs.forEach(pack=>{const b=document.createElement('button');b.type='button';b.className='texra-sticker-pack'+(pack.id===texraActiveStickerPack?' active':'');b.dataset.stickerPack=pack.id;b.textContent=pack.name;nav.append(b)});
 const stickers=texraStickerRecords.filter(x=>x.kind==='sticker'&&x.packId===texraActiveStickerPack);
 grid.replaceChildren();
 if(!stickers.length){const empty=document.createElement('div');empty.className='texra-sticker-empty';empty.textContent='این پک هنوز استیکری ندارد. با «＋ استیکر» چند تصویر اضافه کن.';grid.append(empty);return}
 stickers.forEach(sticker=>{
  const card=document.createElement('div');card.className='texra-sticker-card';
  const send=document.createElement('button');send.type='button';send.className='texra-sticker-send';send.dataset.stickerSend=sticker.id;send.title='ارسال استیکر';
  const img=document.createElement('img');img.alt=sticker.name||'استیکر';img.loading='lazy';const url=URL.createObjectURL(sticker.blob);texraStickerObjectUrls.push(url);img.src=url;send.append(img);
  const remove=document.createElement('button');remove.type='button';remove.className='texra-sticker-delete';remove.dataset.stickerDelete=sticker.id;remove.textContent='×';remove.title='حذف استیکر';
  card.append(send,remove);grid.append(card);
 });
}
$('texraAddStickerPack')?.addEventListener('click',async()=>{
 const name=prompt('نام پک جدید را بنویس:');if(!name||!name.trim())return;
 const pack={id:'pack-'+crypto.randomUUID(),kind:'pack',name:name.trim().slice(0,32),createdAt:Date.now()};
 try{await texraStickerTx('readwrite',s=>s.put(pack));texraStickerRecords.push(pack);texraActiveStickerPack=pack.id;renderTexraStickerPacks()}catch(e){alert('ساخت پک ناموفق بود.')}
});
$('texraChooseSticker')?.addEventListener('click',()=>$('texraStickerInput').click());
$('texraStickerPacks')?.addEventListener('click',e=>{const b=e.target.closest('[data-sticker-pack]');if(!b)return;texraActiveStickerPack=b.dataset.stickerPack;renderTexraStickerPacks()});
$('texraStickerGrid')?.addEventListener('click',async e=>{
 const del=e.target.closest('[data-sticker-delete]');
 if(del){const id=del.dataset.stickerDelete;try{await texraStickerTx('readwrite',s=>s.delete(id));texraStickerRecords=texraStickerRecords.filter(x=>x.id!==id);renderTexraStickerPacks()}catch(err){alert('حذف استیکر انجام نشد.')}return}
 const btn=e.target.closest('[data-sticker-send]');if(!btn)return;
 const item=texraStickerRecords.find(x=>x.id===btn.dataset.stickerSend);if(!item)return;
 const file=new File([item.blob],item.name||'texra-sticker.webp',{type:item.type||item.blob.type||'image/webp'});
 await sendAttachment(file);
});
$('texraStickerInput')?.addEventListener('change',async e=>{
 const files=[...(e.target.files||[])];e.target.value='';if(!files.length)return;
 if(!texraStickerDb)await loadTexraStickerLibrary();
 for(const file of files){
  if(!file.type.startsWith('image/')){alert('فقط فایل تصویری می‌توانی به پک اضافه کنی.');continue}
  if(file.size>15*1024*1024){alert('حجم هر استیکر باید حداکثر ۱۵ مگابایت باشد.');continue}
  const item={id:'sticker-'+crypto.randomUUID(),kind:'sticker',packId:texraActiveStickerPack,name:file.name,type:file.type,blob:file,createdAt:Date.now()};
  try{await texraStickerTx('readwrite',s=>s.put(item));texraStickerRecords.push(item)}catch(err){alert('ذخیره استیکر ناموفق بود.');break}
 }
 renderTexraStickerPacks();
});
loadTexraStickerLibrary();
$('texraChooseGif')?.addEventListener('click',()=>$('texraGifInput').click());
$('texraGifInput')?.addEventListener('change',async e=>{const file=e.target.files?.[0];if(file){if(file.size>15*1024*1024)alert('حجم GIF باید حداکثر ۱۵ مگابایت باشد.');else await sendAttachment(file)}e.target.value=''});
document.addEventListener('click',event=>{
 if(!event.target.closest('.composer-attach-wrap'))closeTexraAttachMenu();
 if(!event.target.closest('.composer-emoji-menu')&&!event.target.closest('#emojiBtn'))setTexraMediaKeyboard(false);
});
document.addEventListener('keydown',event=>{if(event.key==='Escape')closeTexraAttachMenu()});
let activeRecorder=null,recordingChunks=[],recordingStream=null,recordingMode='audio',recordingStartedAt=0,recordingClock=null,recordingLocked=false,recordingPaused=false,recordingPointerId=null,recordingStartX=0,recordingStartY=0,recordingHoldTimer=null,recordingHoldStarted=false,recordingFingerDown=false,recordingLockRequested=false;
let selectedVoiceExpiry=null,selectedVoiceOnce=false;
const recordButton=$('micBtn'),recordingUI=$('recordingUI'),recordingTimer=$('recordingTimer'),recordingHint=$('recordingHint'),recordingCancel=$('recordingCancel'),recordingPause=$('recordingPause'),recordingSend=$('recordingSend'),recordingLock=$('recordingLock');
 const recordingButtonWrap=recordButton.closest('.composer-send-wrap');
function updateRecordButton(){
 const camera=recordingMode==='video';
 recordButton.innerHTML=camera?'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="13" height="12" rx="3"/><path d="m16 10 5-3v10l-5-3z"/></svg>':'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4m-4 0h8"/></svg>';
 recordButton.title=camera?'ضبط ویدئو مسیج':'ضبط پیام صوتی';
 recordButton.setAttribute('aria-label',recordButton.title);
}
function formatRecordingTime(ms){const t=Math.max(0,Math.floor(ms/1000));return '0:'+String(t).padStart(2,'0')+','+String(Math.floor((ms%1000)/100)) }
function showRecordingUI(locked=false){
 recordingLocked=locked;
 const allowLimitedVoice=activeConversation()?.type==='personal';
 recordingLock.classList.toggle('hidden',!allowLimitedVoice);
 recordingUI.classList.add('active');$('messageForm').classList.add('is-recording');if(recordingButtonWrap)recordingButtonWrap.style.setProperty('display','none','important');
 recordingUI.classList.toggle('locked',locked);
 recordingHint.textContent=locked?'':'برای لغو کردن، نوار را بکشید';
 recordingCancel.textContent=locked?'لغو':'';
 recordingLock.classList.remove('hidden');recordingLock.innerHTML=locked?'<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="19" fill="none" stroke="#68747a" stroke-width="3" stroke-dasharray="82 30"/><text x="24" y="30" text-anchor="middle" font-size="18" fill="#68747a">1</text></svg>':'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>';
 recordingPause.classList.toggle('hidden',!locked);
 recordingSend.classList.toggle('hidden',!locked);
}
function hideRecordingUI(){
 recordingHoldStarted=false;recordingLockRequested=false;
 recordingUI.classList.remove('active','locked');$('messageForm').classList.remove('is-recording');if(recordingButtonWrap)recordingButtonWrap.style.removeProperty('display');
 recordButton.classList.remove('recording');
 recordingLock.classList.add('hidden');$('voiceOptionsMenu').classList.remove('show');
 if(recordingClock){clearInterval(recordingClock);recordingClock=null}
 recordingTimer.textContent='0:00,0';
 recordingPaused=false;recordingLocked=false;recordingHint.textContent='برای لغو کردن، نوار را بکشید';
}
async function beginRecording(){
 if(recordingHoldStarted||activeRecorder)return;
 if(!activeConversation()){alert('اول یک گفتگو را باز کن.');return}
 if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){alert('ضبط در این مرورگر پشتیبانی نمی‌شود.');return}
 recordingHoldStarted=true;
 try{
  recordingStream=await navigator.mediaDevices.getUserMedia(recordingMode==='video'?{video:{facingMode:'user'},audio:true}:{audio:true});
  recordingChunks=[];
  const opts=recordingMode==='video'&&MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')?{mimeType:'video/webm;codecs=vp8,opus'}:{};
  activeRecorder=new MediaRecorder(recordingStream,opts);
  activeRecorder.ondataavailable=e=>{if(e.data.size)recordingChunks.push(e.data)};
  activeRecorder.onstop=async()=>{
   const mode=recordingMode,blob=new Blob(recordingChunks,{type:activeRecorder?.mimeType||(mode==='video'?'video/webm':'audio/webm')});
   recordingStream?.getTracks().forEach(t=>t.stop());recordingStream=null;
   const shouldSend=recordingShouldSend;
   const voiceOptions=mode==='audio'&&activeConversation()?.type==='personal'&&(selectedVoiceOnce||selectedVoiceExpiry!==null)?{once:selectedVoiceOnce,expirySeconds:selectedVoiceExpiry}:null;
   selectedVoiceOnce=false;selectedVoiceExpiry=null;paintVoiceOnceLock(false);
   activeRecorder=null;recordingShouldSend=false;recordingHoldStarted=false;hideRecordingUI();
   if(shouldSend&&blob.size){
    const ext='webm';
    await sendAttachment(new File([blob],(mode==='video'?'video-message-':'voice-')+Date.now()+'.'+ext,{type:blob.type}),voiceOptions);
   }
  };
  activeRecorder.start();recordingStartedAt=Date.now();showRecordingUI(recordingLockRequested);recordButton.classList.add('recording');if(!recordingFingerDown&&!recordingLockRequested)stopRecording(true);
  recordingClock=setInterval(()=>{if(!recordingPaused)recordingTimer.textContent=formatRecordingTime(Date.now()-recordingStartedAt)},100);
 }catch(error){
  recordingStream?.getTracks().forEach(t=>t.stop());recordingStream=null;activeRecorder=null;recordingHoldStarted=false;hideRecordingUI();
  alert('دسترسی به میکروفن یا دوربین ممکن نشد: '+error.message);
 }
}
let recordingShouldSend=false;
function stopRecording(send){
 if(!activeRecorder)return;
 recordingShouldSend=send;
 try{if(activeRecorder.state!=='inactive')activeRecorder.stop();else hideRecordingUI()}catch(e){hideRecordingUI()}
}
function cancelRecording(){recordingShouldSend=false;recordingLocked=true;if(activeRecorder&&activeRecorder.state!=='inactive')activeRecorder.stop();else hideRecordingUI()}
function toggleRecordingPause(){
 if(!activeRecorder)return;
 if(recordingPaused){activeRecorder.resume();recordingPaused=false;recordingPause.textContent='Ⅱ';recordingStartedAt=Date.now()-(Number(recordingTimer.dataset.elapsed||0))}
 else{activeRecorder.pause();recordingPaused=true;recordingTimer.dataset.elapsed=String(Date.now()-recordingStartedAt);recordingPause.textContent='▶'}
}
recordButton.addEventListener('pointerdown',event=>{
 if(event.button!==undefined&&event.button!==0)return;
 if(recordingPointerId!==null)return;
 event.preventDefault();
 recordingFingerDown=true;recordingPointerId=event.pointerId;
 recordingStartX=event.clientX;recordingStartY=event.clientY;
 recordingHoldStarted=false;recordingLockRequested=false;
 try{recordButton.setPointerCapture(event.pointerId)}catch(e){}
 recordingHoldTimer=setTimeout(()=>{if(recordingFingerDown&&recordingPointerId===event.pointerId)beginRecording()},190);
});
document.addEventListener('pointermove',event=>{
 if(recordingPointerId===null||event.pointerId!==recordingPointerId||!recordingHoldStarted||recordingLockRequested)return;
 const dy=event.clientY-recordingStartY,dx=event.clientX-recordingStartX;
 if(dy<-65){
  recordingLockRequested=true;
  if(activeRecorder&&activeRecorder.state==='recording'){
   showRecordingUI(true);
   recordButton.classList.remove('recording');
   try{if(recordButton.hasPointerCapture(event.pointerId))recordButton.releasePointerCapture(event.pointerId)}catch(e){}
   clearTimeout(recordingHoldTimer);recordingHoldTimer=null;
   recordingPointerId=null;recordingFingerDown=false;
  }
 }
 else if(dx <= -90){cancelRecording()}
});
document.addEventListener('pointerup',event=>{
 if(recordingPointerId===null||event.pointerId!==recordingPointerId)return;
 clearTimeout(recordingHoldTimer);recordingHoldTimer=null;
 recordingPointerId=null;recordingFingerDown=false;
 if(!recordingHoldStarted){recordingMode=recordingMode==='audio'?'video':'audio';updateRecordButton();return}
 if(!recordingLockRequested)stopRecording(true);
});
document.addEventListener('pointercancel',event=>{
 if(recordingPointerId!==null&&event.pointerId===recordingPointerId){
  clearTimeout(recordingHoldTimer);recordingHoldTimer=null;
  recordingPointerId=null;recordingFingerDown=false;
  if(recordingHoldStarted&&!recordingLockRequested)cancelRecording();
 }
});
recordingCancel.addEventListener('click',cancelRecording);
recordingPause.addEventListener('click',toggleRecordingPause);
recordingSend.addEventListener('click',()=>stopRecording(true));
recordingLock.addEventListener('click',()=>{if(activeConversation()?.type!=='personal')return;showRecordingUI(true);selectedVoiceOnce=!selectedVoiceOnce;selectedVoiceExpiry=null;paintVoiceOnceLock(selectedVoiceOnce);recordingHint.textContent=selectedVoiceOnce?'فقط یک بار پخش':'برای لغو کردن، نوار را بکشید';$('voiceOptionsMenu').classList.toggle('show',selectedVoiceOnce)});
function paintVoiceOnceLock(active){recordingLock.classList.toggle('voice-once-selected',active);recordingLock.setAttribute('aria-pressed',String(active));if(active){recordingLock.style.setProperty('background','#bfe8ff','important');recordingLock.style.setProperty('background-color','#bfe8ff','important');recordingLock.style.setProperty('background-image','linear-gradient(145deg,#e4f7ff 0%,#a9ddff 100%)','important');recordingLock.style.setProperty('color','#075985','important');recordingLock.style.setProperty('border','1px solid #8bcfff','important');recordingLock.style.setProperty('box-shadow','0 0 0 2px rgba(153,215,255,.35),0 0 16px rgba(125,200,255,.95),inset 0 1px 3px rgba(255,255,255,.95)','important');}else{['background','background-color','background-image','color','border','box-shadow'].forEach(property=>recordingLock.style.removeProperty(property));}}

updateRecordButton();
$('unblockFromComposerBtn')?.addEventListener('click',async()=>{
 const chat=activeConversation(),targetId=String(chat?.otherUserId||'');
 if(!chat||!targetId||!blockedUserIds.has(targetId))return;
 const button=$('unblockFromComposerBtn');button.disabled=true;
 const {error}=await client.from('texra_user_blocks').delete().eq('blocker_id',currentUser.id).eq('blocked_id',targetId);
 button.disabled=false;
 if(error){showProfileToast('رفع مسدودی انجام نشد: '+error.message);return}
 blockedUserIds.delete(targetId);showProfileToast('مسدودی کاربر برداشته شد');renderChats();renderMessages();
});
$('messageForm').addEventListener('submit',async event=>{
 event.preventDefault();if(messageSending)return;
 const input=$('messageInput');
 // Keep the mobile keyboard open after tapping Send.
 input.focus({preventScroll:true});
 const value=input.value.trim(),chat=activeConversation();if(!value)return;if(chat?.type==='personal'&&blockedUserIds.has(String(chat.otherUserId||'')))return;
 if(!chat)return alert('اول از بخش مخاطبین یک گفتگو شروع کن.');
 if(!currentUser?.id)return alert('نشست شما معتبر نیست؛ دوباره وارد حساب شو.');
 messageSending=true;const submitButton=$('sendMessageBtn');if(submitButton)submitButton.disabled=true;
 try{
  const {data:sentMessage,error}=await client.from('messages').insert({conversation_id:chat.id,sender_id:currentUser.id,body:value,...(replyTarget?{reply_to:replyTarget.id}:{})}).select('id,created_at').single();
  if(error)throw error;
  // Render the confirmed message without the 480ms fly-in animation that made the chat feel like it jumped.
  messageToAnimateId=null;
  const confirmedAt=sentMessage.created_at||new Date().toISOString();
  chat.messages=Array.isArray(chat.messages)?chat.messages:[];
  if(!chat.messages.some(item=>String(item.id)===String(sentMessage.id))){
   chat.messages.push({id:sentMessage.id,conversation_id:chat.id,sender_id:currentUser.id,body:value,created_at:confirmedAt,mine:true,read:false});
  }
  chat.hasMessages=true;chat.messagesLoaded=true;chat.preview=value;chat.time=faTime(confirmedAt);
  input.value='';try{localStorage.removeItem('texra-draft-'+String(currentUser?.id||'guest')+'-'+String(chat.id))}catch(e){}resizeMessageInput();void stopOwnTypingBroadcast();replyTarget=null;$('replyPreview').classList.remove('show');
  if(activeConversation()?.id===chat.id)renderMessages();
  renderChats();
  // The INSERT is already committed. The active-chat Realtime subscription refreshes
  // server state; avoid a second full history fetch on the send path.
  input.focus({preventScroll:true});
 }catch(error){alert('پیام ارسال نشد: '+(error?.message||'خطای ناشناخته'))}
 finally{messageSending=false;if(submitButton)submitButton.disabled=false}
});
$('wallpaperBtn').addEventListener('click',openWallpaper);$('headerWallpaper')?.addEventListener('click',openWallpaper);$('closeModal').addEventListener('click',closeWallpaper);$('logoutBtn').addEventListener('click',logout);
$('backBtn').addEventListener('click',()=>{disconnectConversationTypingRealtime();$('app').classList.remove('mobile-chat','chat-screen-open');applyBottomNavVisibility()});
$('navChats').addEventListener('click',()=>{disconnectConversationTypingRealtime();$('app').classList.remove('mobile-chat','chat-screen-open');applyBottomNavVisibility()});
document.querySelectorAll('.wallpaper-option').forEach(button=>button.addEventListener('click',()=>setWallpaper(button.dataset.bg)));
$('wallpaperModal').addEventListener('click',event=>{if(event.target===$('wallpaperModal'))closeWallpaper()});
async function createGroupOrChannel(kind){
 const state={step:1,title:'',description:'',file:null,isPublic:false,username:'',members:[]};
 const overlay=$('utilityOverlay'),content=$('utilityContent');
 const isGroup=kind==='group';
 const titleText=isGroup?'ساخت گروه جدید':'ساخت کانال جدید';
 function render(){
  $('utilityTitle').textContent=titleText;
  $('utilitySubtitle').textContent=isGroup?'مرحله‌به‌مرحله مثل تلگرام':'تنظیمات کانال را مرحله‌به‌مرحله کامل کن';
  const total=3;
  const stepLabel=(isGroup?['اطلاعات گروه','نوع گروه','افزودن اعضا']:['اطلاعات کانال','نوع کانال','افزودن اعضا'])[state.step-1];
  content.innerHTML='<div class="creation-progress"><div class="creation-progress-track"><i style="width:'+Math.round(state.step/total*100)+'%"></i></div><small>مرحله '+state.step+' از '+total+' · '+stepLabel+'</small></div><div class="creation-step" id="creationStep"></div>';
  const pane=$('creationStep');
  if(state.step===1){
   pane.innerHTML='<div class="creation-avatar-wrap"><label class="creation-avatar" for="creationPhoto"><span id="creationPhotoPreview">＋</span></label><input id="creationPhoto" type="file" accept="image/*" hidden><small>افزودن عکس '+(isGroup?'گروه':'کانال')+' · اختیاری</small></div><label class="creation-label" for="creationTitle">نام '+(isGroup?'گروه':'کانال')+'</label><input class="creation-input" id="creationTitle" maxlength="80" placeholder="یک نام انتخاب کن"><label class="creation-label" for="creationDescription">توضیحات · اختیاری</label><textarea class="creation-input creation-textarea" id="creationDescription" maxlength="255" placeholder="درباره '+(isGroup?'گروه':'کانال')+' بنویس..."></textarea><div class="creation-hint">بعداً هم می‌توانی اطلاعات '+(isGroup?'گروه':'کانال')+' را ویرایش کنی.</div><button class="creation-primary" id="creationNext">بعدی <span>←</span></button>';
   $('creationTitle').value=state.title;$('creationDescription').value=state.description;
   $('creationTitle').addEventListener('input',e=>state.title=e.target.value);
   $('creationDescription').addEventListener('input',e=>state.description=e.target.value);
   $('creationPhoto').addEventListener('change',e=>{
    const file=e.target.files?.[0];if(!file)return;
    if(!file.type.startsWith('image/')){alert('فقط فایل تصویری انتخاب کن.');e.target.value='';return}
    if(file.size>5*1024*1024){alert('حجم عکس باید کمتر از ۵ مگابایت باشد.');e.target.value='';return}
    state.file=file;
    const reader=new FileReader();reader.onload=()=>{$('creationPhotoPreview').innerHTML='<img alt="پیش‌نمایش عکس" src="'+reader.result+'">'};reader.readAsDataURL(file);
   });
   $('creationNext').addEventListener('click',()=>{
    if(!state.title.trim()){alert('نام '+(isGroup?'گروه':'کانال')+' را وارد کن.');return}
    state.step=2;render();
   });
  }else if(state.step===2){
   const entityLabel=isGroup?'گروه':'کانال';
   pane.innerHTML='<div class="creation-section-title">چه کسانی می‌توانند '+entityLabel+' را پیدا کنند؟</div><button type="button" class="creation-choice '+(state.isPublic?'selected':'')+'" id="creationPublic"><span class="creation-choice-icon">🌐</span><span><b>'+entityLabel+' عمومی</b><small>همه می‌توانند با شناسه آن را پیدا کنند و وارد شوند.</small></span><i>'+(state.isPublic?'●':'○')+'</i></button><button type="button" class="creation-choice '+(!state.isPublic?'selected':'')+'" id="creationPrivate"><span class="creation-choice-icon">🔒</span><span><b>'+entityLabel+' خصوصی</b><small>فقط افراد دعوت‌شده می‌توانند به آن دسترسی داشته باشند.</small></span><i>'+(!state.isPublic?'●':'○')+'</i></button><div id="creationUsernameWrap" class="'+(state.isPublic?'':'hidden')+'"><label class="creation-label" for="creationUsername">شناسه عمومی '+entityLabel+'</label><div class="creation-username"><span>@</span><input class="creation-input" id="creationUsername" maxlength="32" placeholder="'+(isGroup?'texra_group':'texra_news')+'"></div><div class="creation-hint">۵ تا ۳۲ نویسه انگلیسی؛ حروف، عدد و زیرخط. شناسه باید آزاد باشد.</div></div><div class="creation-hint">تنظیم حریم خصوصی را می‌توانی بعداً از مدیریت '+entityLabel+' تغییر بدهی.</div><div class="creation-actions"><button class="creation-secondary" id="creationBack">بازگشت</button><button class="creation-primary" id="creationNext">بعدی <span>←</span></button></div>';
   $('creationUsername')?.addEventListener('input',e=>state.username=e.target.value.toLowerCase().replace(/[^a-z0-9_]/g,''));
   $('creationPublic').addEventListener('click',()=>{state.isPublic=true;render()});
   $('creationPrivate').addEventListener('click',()=>{state.isPublic=false;render()});
   $('creationBack').addEventListener('click',()=>{state.step=1;render()});
   $('creationNext').addEventListener('click',()=>{
    if(state.isPublic&&!/^[a-z][a-z0-9_]{4,31}$/.test(state.username)){alert('شناسه عمومی باید ۵ تا ۳۲ نویسه باشد و با حرف انگلیسی شروع شود.');return}
    state.step=3;render();
   });
  }else{
   const selected=state.members.map(m=>'<span class="creation-chip">@'+escapeHtml(m.username||m.display_name||'کاربر')+' <button type="button" data-remove-member="'+m.user_id+'" aria-label="حذف">×</button></span>').join('');
   pane.innerHTML='<div class="creation-section-title">'+(isGroup?'اعضای گروه را انتخاب کن':'افرادی را که می‌خواهی همین حالا عضو کانال شوند انتخاب کن')+'</div><div class="creation-add-row"><input class="creation-input" id="creationMemberInput" placeholder="شناسه کاربری، بدون @"><button type="button" id="creationAddMember">افزودن</button></div><div class="creation-hint">شناسه هر فرد را وارد کن و روی افزودن بزن.</div><div class="creation-members" id="creationMembers">'+(selected||'<div class="creation-no-members">هنوز عضوی انتخاب نشده است.</div>')+'</div><div class="creation-hint">'+(isGroup?'افزودن عضو اختیاری است؛ می‌توانی گروه را فقط با خودت بسازی و بعداً افراد را دعوت کنی.':'افزودن عضو اختیاری است؛ بعداً هم می‌توانی افراد بیشتری دعوت کنی.')+'</div><div class="creation-actions"><button class="creation-secondary" id="creationBack">بازگشت</button><button class="creation-primary" id="creationCreate">'+(isGroup?'ساخت گروه':'ساخت کانال')+' <span>✓</span></button></div>';
   const addMember=async()=>{
    const input=$('creationMemberInput'),username=input.value.trim().replace(/^@/,'');if(!username)return;
    if(state.members.some(m=>(m.username||'').toLowerCase()===username.toLowerCase())){alert('این عضو قبلاً اضافه شده است.');return}
    const addBtn=$('creationAddMember');addBtn.disabled=true;addBtn.textContent='...';
    const {data,error}=await client.rpc('texra_search_users',{p_query:username});
    addBtn.disabled=false;addBtn.textContent='افزودن';
    if(error){alert('جستجوی کاربر ناموفق بود: '+error.message);return}
    const found=(data||[]).find(x=>(x.username||'').toLowerCase()===username.toLowerCase());
    if(!found){alert('کاربری با این شناسه پیدا نشد: @'+username);return}
    if(found.user_id===currentUser.id){alert('نمی‌توانی خودت را به‌عنوان عضو اضافه کنی.');return}
    state.members.push({user_id:found.user_id,username:found.username,display_name:found.display_name});
    input.value='';render();
   };
   $('creationAddMember').addEventListener('click',addMember);
   $('creationMemberInput').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();addMember()}});
   pane.querySelectorAll('[data-remove-member]').forEach(btn=>btn.addEventListener('click',()=>{state.members=state.members.filter(m=>m.user_id!==btn.dataset.removeMember);render()}));
   $('creationBack').addEventListener('click',()=>{state.step=2;render()});
   $('creationCreate').addEventListener('click',async()=>{
    const button=$('creationCreate');button.disabled=true;button.textContent='در حال ساخت...';
    let avatarUrl=null;
    try{
     if(state.file){
      const safeName=state.file.name.replace(/[^a-zA-Z0-9._-]/g,'_').slice(-80);
      const path=currentUser.id+'/conversations/'+Date.now()+'-'+safeName;
      const {data:uploadData,error:uploadError}=await client.storage.from('texra-media').upload(path,state.file,{upsert:false,contentType:state.file.type});
      if(uploadError)throw uploadError;
      avatarUrl=client.storage.from('texra-media').getPublicUrl(uploadData.path).data.publicUrl;
     }
     const {data,error}=await client.rpc('texra_create_conversation_v2',{
      p_member_ids:state.members.map(m=>m.user_id),p_title:state.title.trim(),p_type:kind,
      p_description:state.description.trim()||null,p_avatar_url:avatarUrl,
      p_is_public:state.isPublic,p_username:state.isPublic?state.username:null
     });
     if(error)throw error;
     closeUtility();await loadConversations();
     const index=chats.findIndex(c=>c.id===data);if(index>=0)openChat(index);
     setMainScreen('chats');
    }catch(error){alert('ساخت '+(isGroup?'گروه':'کانال')+' ناموفق بود: '+(error.message||'خطای نامشخص'));button.disabled=false;button.textContent=isGroup?'ساخت گروه':'ساخت کانال'}
   });
  }
 }
 render();overlay.classList.add('show');applyBottomNavVisibility();
}
$('newChatBtn').addEventListener('click',()=>{
 const choice=prompt('شروع گفتگوی جدید:\\n1 - گفتگوی خصوصی\\n2 - ساخت گروه\\n3 - ساخت کانال\\n\\nشماره را وارد کن:');
 if(choice==='2'){createGroupOrChannel('group');return}
 if(choice==='3'){createGroupOrChannel('channel');return}
 renderContacts();setMainScreen('contacts');$('contactSearch').focus();
});
$('storyCameraBtn').addEventListener('click',openTexraStoryComposer);

async function openSavedMessages(){
 closeUtility();
 if(!currentUser?.id)return alert('ابتدا وارد حساب TEXRA شو.');
 try{
  const {data:savedConversationId,error}=await client.rpc('texra_open_saved_conversation');
  if(error)throw error;
  if(!chats.some(chat=>String(chat.id)===String(savedConversationId)))await loadConversations();
  const savedChat=chats.find(chat=>String(chat.id)===String(savedConversationId));
  if(!savedChat)throw new Error('گفتگوی ذخیره‌شده دریافت نشد؛ دوباره تلاش کن.');
  setMainScreen('chats');
  openChat(savedConversationId);
 }catch(error){
  alert('باز کردن پیام‌های ذخیره‌شده ناموفق بود: '+(error?.message||'خطای نامشخص'));
 }
}
function openUtilityMenu(){
 const overlay=$('utilityOverlay'),content=$('utilityContent');
 $('utilityTitle').textContent='بیشتر';$('utilitySubtitle').textContent='ابزارهای شخصی TEXRA';
 content.innerHTML='';
 const items=[['🔖','پیام‌های ذخیره‌شده','saved'],['👥','ساخت گروه جدید','create-group'],['📢','ساخت کانال جدید','create-channel']];
 items.forEach(([icon,label,type])=>{const b=document.createElement('button');b.className='utility-menu-item';b.innerHTML='<span class="utility-menu-icon"></span><span class="utility-menu-label"></span><span class="utility-chevron">‹</span>';b.querySelector('.utility-menu-icon').textContent=icon;b.querySelector('.utility-menu-label').textContent=label;b.addEventListener('click',()=>{if(type==='saved'){closeUtility();openSavedMessages();return}if(type==='create-group'||type==='create-channel'){closeUtility();createGroupOrChannel(type==='create-group'?'group':'channel');return}loadUtilityPanel(type)});content.append(b)});
 overlay.classList.add('show');applyBottomNavVisibility();
}
async function loadUtilityPanel(type){
 const content=$('utilityContent');content.innerHTML='<div class="utility-empty">در حال بارگذاری...</div>';
 $('utilityTitle').textContent=type==='saved'?'پیام‌های ذخیره‌شده':'تماس‌ها';$('utilitySubtitle').textContent='اطلاعات مختص حساب شما';
 if(!currentUser){content.textContent='ابتدا وارد حساب شوید.';return}
 const table=type==='saved'?'texra_saved_messages':'texra_call_history';
 const fields=type==='saved'?'id,message_id,conversation_id,sender_id,body,saved_at':'id,peer_name,call_type,direction,status,created_at';
 const {data,error}=await client.from(table).select(fields).eq('user_id',currentUser.id).order(type==='saved'?'saved_at':'created_at',{ascending:false}).limit(100);
 if(error){content.innerHTML='';const msg=document.createElement('div');msg.className='utility-empty';msg.textContent=error.message.includes('does not exist')?'برای فعال‌شدن این بخش، ابتدا فایل SQL همراه نسخه را در Supabase اجرا کن.':'خطا در دریافت اطلاعات: '+error.message;content.append(msg);return}
 content.innerHTML='';
 if(!data?.length){const empty=document.createElement('div');empty.className='utility-empty';empty.textContent=type==='saved'?'هنوز پیامی ذخیره نکرده‌ای. برای ذخیره، روی پیام نگه‌دار و گزینه «ذخیره» را بزن.':'هنوز سابقه تماسی ثبت نشده است.';content.append(empty);return}
 data.forEach(row=>{const item=document.createElement('article');item.className='utility-record';const title=document.createElement('strong'),desc=document.createElement('p'),time=document.createElement('small');
 if(type==='saved'){title.textContent='پیام ذخیره‌شده';desc.textContent=row.body;time.textContent=new Date(row.saved_at).toLocaleString('fa-IR')}
 else{title.textContent=row.peer_name||'کاربر TEXRA';desc.textContent=(row.direction==='outgoing'?'تماس خروجی':'تماس ورودی')+' · '+(row.call_type==='video'?'تصویری':'صوتی')+' · '+(row.status||'ثبت‌شده');time.textContent=new Date(row.created_at).toLocaleString('fa-IR')}
 item.append(title,desc,time);content.append(item)});
}
function closeUtility(){ $('utilityOverlay').classList.remove('show');applyBottomNavVisibility() }
$('dashboardMenuBtn').addEventListener('click',openUtilityMenu);
$('utilityClose').addEventListener('click',closeUtility);
$('utilityOverlay').addEventListener('click',e=>{if(e.target===$('utilityOverlay'))closeUtility()});


async function openConversationInfo(){
 const chat=activeConversation();if(!chat||chat.type==='personal'||chat.type==='saved')return;
 if(chat.type==='channels'){
  const layer=$('channelProfileScreen');
  if(!layer){alert('صفحه پروفایل کانال بارگذاری نشده است.');return}
  layer.classList.add('show');document.body.classList.add('texra-channel-profile-open');
  const scroller=$('channelProfileScroll');scroller.scrollTop=0;
  $('channelProfileName').textContent=chat.name||'کانال TEXRA';
  $('channelProfileAvatar').textContent=(chat.name||'ک').trim().slice(0,1);
  $('channelProfileAvatar').style.backgroundImage='';
  $('channelProfileBio').textContent='در حال دریافت اطلاعات کانال...';
  $('channelProfileCount').textContent='... مشترک';
  $('channelProfileUsername').textContent='';
  $('channelProfileGallery').replaceChildren();
  $('channelProfileMediaEmpty').textContent='در حال دریافت رسانه‌ها...';
  const {data:conversation,error}=await client.from('conversations').select('id,title,conversation_type,description,username,is_public,invite_code,avatar_url,created_by').eq('id',chat.id).maybeSingle();
  if(error||!conversation){$('channelProfileBio').textContent='دریافت اطلاعات کانال ناموفق بود: '+(error?.message||'کانال پیدا نشد');return}
  const {data:members,error:membersError}=await client.from('conversation_members').select('user_id,role,joined_at').eq('conversation_id',chat.id);
  if(membersError){$('channelProfileBio').textContent='دریافت اعضا ناموفق بود: '+membersError.message;return}
  const channelName=conversation.title||chat.name||'کانال TEXRA';
  $('channelProfileName').textContent=channelName;
  if($('channelProfileName').nextElementSibling?.classList.contains('texra-verified-badge'))$('channelProfileName').nextElementSibling.remove();
  const {data:channelVerifiedRow}=await client.from('texra_admin_verified_channels').select('conversation_id').eq('conversation_id',chat.id).maybeSingle();
  if(channelVerifiedRow)$('channelProfileName').after(createVerifiedBadge());
  $('channelProfileAvatar').textContent=channelName.trim().slice(0,1);
  if(conversation.avatar_url){$('channelProfileAvatar').textContent='';$('channelProfileAvatar').style.backgroundImage='url("'+conversation.avatar_url.replace(/"/g,'%22')+'")'}
  $('channelProfileCount').textContent=(members||[]).length.toLocaleString('fa-IR')+' مشترک';
  $('channelProfileBio').textContent=conversation.description||'توضیحی برای این کانال ثبت نشده است.';
  $('channelProfileUsername').textContent=conversation.is_public&&conversation.username?'@'+conversation.username:'کانال خصوصی';
  $('channelProfileInvite').textContent=conversation.is_public?'کانال عمومی':'لینک دعوت';
  $('channelProfileInviteValue').textContent=conversation.is_public&&conversation.username?'texra.ir/'+conversation.username:(conversation.invite_code||'برای دریافت لینک دعوت از مدیر کانال کمک بگیر');
  const myMemberRow=(members||[]).find(m=>m.user_id===currentUser.id);
   const isChannelCreator=conversation.created_by===currentUser.id;
   const isChannelMember=!!myMemberRow||isChannelCreator;
   const myRole=isChannelCreator?'owner':(myMemberRow?.role||'member');
   const isChannelAdmin=isChannelCreator||myRole==='owner'||myRole==='admin';
   $('channelOwnerAdminPanel')?.classList.toggle('hidden',!isChannelAdmin);
   $('channelProfileActions')?.classList.toggle('hidden',isChannelAdmin);
   $('channelProfileManage').classList.add('hidden');
   $('channelProfileEdit')?.classList.toggle('hidden',!isChannelAdmin);
   $('channelProfileEdit').onclick=()=>{closeChannelProfile();handleChatAction('manage')};
   $('ownerChannelMembersCount').textContent=(members||[]).length.toLocaleString('fa-IR');
   $('ownerChannelAdminsCount').textContent=(members||[]).filter(m=>m.role==='admin').length.toLocaleString('fa-IR');
   const ownerMuteKey='texra-muted-channel-'+chat.id;
   const ownerMuted=localStorage.getItem(ownerMuteKey)==='true';
   $('ownerChannelMuteLabel').textContent=ownerMuted?'فعال‌کردن صدا':'بی‌صدا کردن';
   $('ownerChannelMute').classList.toggle('is-muted',ownerMuted);
   $('ownerChannelMute').onclick=()=>{const muted=localStorage.getItem(ownerMuteKey)==='true';localStorage.setItem(ownerMuteKey,String(!muted));$('ownerChannelMuteLabel').textContent=muted?'بی‌صدا کردن':'فعال‌کردن صدا';$('ownerChannelMute').classList.toggle('is-muted',!muted)};
   $('ownerChannelLive').onclick=()=>{closeChannelProfile();handleChatAction('manage')};
   $('ownerChannelStory').onclick=()=>$('channelProfileShare').click();
   $('ownerChannelSettings').onclick=()=>{closeChannelProfile();handleChatAction('manage')};
   async function showChannelPeople(role){
    const page=$('channelSubscribersScreen');
    const content=$('channelSubscribersContent');
    $('channelSubscribersTitle').textContent=role==='admins'?'مدیران کانال':'مشترکین کانال';
    $('channelSubscribersSubtitle').textContent='در حال دریافت فهرست...';
    content.replaceChildren();
    page.classList.add('show');page.setAttribute('aria-hidden','false');document.body.classList.add('texra-subscribers-open');applyBottomNavVisibility();
    const {data:latestMembers,error:latestError}=await client.from('conversation_members').select('user_id,role,joined_at').eq('conversation_id',chat.id).order('joined_at',{ascending:true});
    if(latestError){content.textContent='دریافت فهرست ناموفق بود: '+latestError.message;return}
    const selected=(latestMembers||[]).filter(m=>role==='admins'?(m.role==='owner'||m.role==='admin'):true);
    const ids=selected.map(m=>m.user_id);
    const {data:people,error:peopleError}=ids.length?await client.from('texra_profiles').select('user_id,username,display_name,avatar_url').in('user_id',ids):{data:[],error:null};
    if(peopleError){content.textContent='دریافت اطلاعات کاربران ناموفق بود: '+peopleError.message;return}
    const byId=new Map((people||[]).map(p=>[p.user_id,p]));
    $('channelSubscribersSubtitle').textContent=selected.length.toLocaleString('fa-IR')+' نفر';
    if(role==='admins'){
     $('channelSubscribersTitle').textContent='مدیران';
     $('channelSubscribersSubtitle').textContent='';
     const wrap=document.createElement('div');wrap.className='texra-admins-page';
     const panel=document.createElement('div');panel.className='texra-admins-panel';
     const add=document.createElement('button');add.type='button';add.className='texra-admin-add';add.textContent='☆  افزودن مدیر';
     add.onclick=async()=>{
      const username=(prompt('شناسه مشترک موردنظر برای مدیریت را وارد کن:')||'').trim().replace(/^@/,'');
      if(!username)return;
      const target=(latestMembers||[]).find(m=>String((byId.get(m.user_id)||{}).username||'').toLowerCase()===username.toLowerCase());
      let id=target?.user_id;
      if(!id){
       const {data,error}=await client.rpc('texra_search_users',{p_query:username});
       if(error){alert(error.message);return}
       const found=(data||[]).find(p=>String(p.username||'').toLowerCase()===username.toLowerCase());
       id=found?.user_id;
       if(!id||!(latestMembers||[]).some(m=>m.user_id===id)){alert('ابتدا کاربر را به کانال اضافه کن.');return}
      }
      if(!confirm('این مشترک مدیر کانال شود؟'))return;
      const {error}=await client.rpc('texra_manage_conversation',{p_conversation_id:chat.id,p_action:'role',p_target_user_id:id,p_value:'admin'});
      if(error){alert(error.message);return}
      await showChannelPeople('admins');
     };
     panel.append(add);
     selected.forEach(m=>{
      const p=byId.get(m.user_id)||{}, row=document.createElement('div');row.className='texra-admin-person';
      const av=document.createElement('div');av.className='channel-subscriber-avatar';
      if(p.avatar_url){const img=document.createElement('img');img.src=p.avatar_url;img.alt='';av.append(img)}else av.textContent=(p.display_name||p.username||'ک').slice(0,1);
      const info=document.createElement('div');const name=document.createElement('strong');name.textContent=p.display_name||p.username||'کاربر';
      const label=document.createElement('small');label.textContent=m.role==='owner'?'مالک':'مدیر';info.append(name,label);row.append(av,info);panel.append(row);
     });
     const hint=document.createElement('p');hint.textContent='می‌توانید مدیرانی را به کانال اضافه کنید تا در مدیریت آن به شما کمک کنند.';
     wrap.append(panel,hint);content.append(wrap);return;
    }
    const toolbar=document.createElement('div');toolbar.className='channel-subscribers-toolbar';
    if(role==='members'){
     const add=document.createElement('button');add.type='button';add.className='channel-subscribers-action';add.innerHTML='<span aria-hidden="true">＋</span><b>افزودن مشترکین</b>';
     add.addEventListener('click',async()=>{
      const username=(prompt('شناسه کاربر موردنظر را بدون @ وارد کن:')||'').trim().replace(/^@/,'');
      if(!username)return;
      add.disabled=true;
      try{
       const {data:matches,error:searchError}=await client.rpc('texra_search_users',{p_query:username});
       if(searchError)throw searchError;
       const target=(matches||[]).find(x=>(x.username||'').toLowerCase()===username.toLowerCase());
       if(!target)throw new Error('کاربری با این شناسه پیدا نشد.');
       const {error:addError}=await client.rpc('texra_manage_conversation',{p_conversation_id:chat.id,p_action:'add_member',p_target_user_id:target.user_id,p_value:null});
       if(addError)throw addError;
       alert('کاربر با موفقیت به کانال اضافه شد.');
       await showChannelPeople(role);
      }catch(error){alert('افزودن مشترک انجام نشد: '+(error.message||String(error)));add.disabled=false}
     });
     const invite=document.createElement('button');invite.type='button';invite.className='channel-subscribers-action';invite.innerHTML='<span aria-hidden="true">↗</span><b>دعوت از طریق لینک</b>';
     invite.addEventListener('click',async()=>{
      try{
       let link='';
       if(conversation.is_public&&conversation.username)link=location.origin+location.pathname+'?channel='+encodeURIComponent(conversation.username);
       else{
        let code=conversation.invite_code;
        if(!code){const {data,error}=await client.rpc('texra_manage_conversation',{p_conversation_id:chat.id,p_action:'invite',p_target_user_id:null,p_value:null});if(error)throw error;code=data}
        if(!code)throw new Error('لینک دعوت از سرور دریافت نشد.');
        link=location.origin+location.pathname+'?invite='+encodeURIComponent(code);
       }
       try{await navigator.clipboard.writeText(link);alert('لینک دعوت کپی شد.')}catch(_){prompt('لینک دعوت:',link)}
      }catch(error){alert('ساخت لینک دعوت ناموفق بود: '+(error.message||String(error)))}
     });
     toolbar.append(add,invite);
    }
    const searchWrap=document.createElement('label');searchWrap.className='channel-subscribers-search';
    const searchIcon=document.createElement('span');searchIcon.textContent='⌕';searchIcon.setAttribute('aria-hidden','true');
    const search=document.createElement('input');search.type='search';search.placeholder=role==='admins'?'جست‌وجوی مدیران':'جست‌وجوی مشترکین';search.autocomplete='off';
    searchWrap.append(searchIcon,search);toolbar.append(searchWrap);content.append(toolbar);
    const list=document.createElement('div');list.className='channel-subscribers-list';content.append(list);
    function renderRows(){
     const q=search.value.trim().replace(/^@/,'').toLocaleLowerCase();
     const filtered=selected.filter(member=>{const p=byId.get(member.user_id)||{};return [p.display_name,p.username].some(v=>String(v||'').toLocaleLowerCase().includes(q))});
     list.replaceChildren();
     if(!filtered.length){const empty=document.createElement('div');empty.className='utility-empty';empty.textContent=q?'نتیجه‌ای برای این جست‌وجو پیدا نشد.':'هنوز عضوی در این بخش وجود ندارد.';list.append(empty);return}
     filtered.forEach(member=>{
      const p=byId.get(member.user_id)||{},row=document.createElement('article');row.className='channel-subscriber-row';
      const avatar=document.createElement('div');avatar.className='channel-subscriber-avatar';
      if(p.avatar_url){const img=document.createElement('img');img.src=p.avatar_url;img.alt='';img.loading='lazy';img.onerror=()=>{img.remove();avatar.textContent=(p.display_name||p.username||'ک').trim().slice(0,1)};avatar.append(img)}
      else avatar.textContent=(p.display_name||p.username||'ک').trim().slice(0,1);
      const info=document.createElement('div');info.className='channel-subscriber-info';
      const name=document.createElement('strong');name.textContent=p.display_name||p.username||'کاربر TEXRA';
      const detail=document.createElement('small');detail.textContent=(member.role==='owner'?'مالک کانال':member.role==='admin'?'مدیر کانال':'مشترک')+(p.username?' · @'+p.username:'');
      const joined=document.createElement('small');joined.className='channel-subscriber-joined';joined.textContent=member.joined_at?'عضویت در '+new Date(member.joined_at).toLocaleDateString('fa-IR'):'';
      info.append(name,detail,joined);row.append(avatar,info);
      if(role==='members'&&member.role!=='owner'&&member.user_id!==currentUser.id){
       const more=document.createElement('button');more.type='button';more.className='channel-subscriber-more';more.textContent='⋮';more.setAttribute('aria-label','مدیریت مشترک');
       more.addEventListener('click',(event)=>{
        event.stopPropagation();
        document.querySelectorAll('.channel-subscriber-menu-layer').forEach(el=>el.remove());
        document.querySelectorAll('.channel-subscriber-row.is-menu-target').forEach(el=>el.classList.remove('is-menu-target'));
        row.classList.add('is-menu-target');
        const layer=document.createElement('div');layer.className='channel-subscriber-menu-layer';
        const shade=document.createElement('div');shade.className='channel-subscriber-menu-shade';
        const menu=document.createElement('div');menu.className='channel-subscriber-context-menu';menu.setAttribute('role','menu');menu.style.setProperty('width','min(210px, calc(100vw - 36px))','important');menu.style.setProperty('max-width','210px','important');
        const closeMenu=()=>{layer.remove();row.classList.remove('is-menu-target')};
        shade.addEventListener('click',closeMenu);
        const bounds=row.getBoundingClientRect();
        // Anchor the popup immediately below the selected subscriber row.
        menu.style.setProperty('position','fixed','important');
        menu.style.setProperty('left','auto','important');
        menu.style.setProperty('right',Math.max(8,window.innerWidth-bounds.right)+'px','important');
        menu.style.setProperty('top',(bounds.bottom+4)+'px','important');
        menu.style.setProperty('margin','0','important');
        if(member.role!=='admin'){
         const promote=document.createElement('button');promote.type='button';promote.className='channel-subscriber-menu-item';promote.style.setProperty('min-height','48px','important');promote.style.setProperty('padding','6px 11px','important');promote.style.setProperty('font-size','13px','important');promote.innerHTML='<span class="channel-subscriber-menu-icon">☆</span><b>ارتقاء به مدیر</b>';
         promote.addEventListener('click',async()=>{
          promote.disabled=true;
          const {error}=await client.rpc('texra_manage_conversation',{p_conversation_id:chat.id,p_action:'role',p_target_user_id:member.user_id,p_value:'admin'});
          if(error){alert('ارتقاء کاربر ناموفق بود: '+error.message);promote.disabled=false;return}
          closeMenu();await showChannelPeople(role);
         });
         menu.append(promote);
        }
        const remove=document.createElement('button');remove.type='button';remove.className='channel-subscriber-menu-item danger';remove.style.setProperty('min-height','48px','important');remove.style.setProperty('padding','6px 11px','important');remove.style.setProperty('font-size','13px','important');remove.innerHTML='<span class="channel-subscriber-menu-icon">⊖</span><b>حذف از کانال</b>';
        remove.addEventListener('click',async()=>{
         if(!confirm('این کاربر از کانال حذف شود؟'))return;
         remove.disabled=true;
         const {error}=await client.rpc('texra_manage_conversation',{p_conversation_id:chat.id,p_action:'remove_member',p_target_user_id:member.user_id,p_value:null});
         if(error){alert('حذف مشترک ناموفق بود: '+error.message);remove.disabled=false;return}
         closeMenu();await showChannelPeople(role);
        });
        menu.append(remove);
        const date=document.createElement('div');date.className='channel-subscriber-menu-date';date.style.setProperty('padding','8px 9px','important');date.style.setProperty('font-size','10px','important');date.textContent=member.joined_at?'در تاریخ '+new Date(member.joined_at).toLocaleDateString('fa-IR')+' پیوست':'';
        layer.append(shade,menu);menu.append(date);$('channelSubscribersScreen').append(layer);
        // Keep the menu below the row unless the screen edge leaves no room.
        const placeMenu=()=>{
         if(!layer.isConnected)return;
         const r=row.getBoundingClientRect(), height=menu.getBoundingClientRect().height;
         const below=r.bottom+4;
         const top=below+height<=window.innerHeight-8?below:Math.max(8,r.top-height-4);
         menu.style.setProperty('top',top+'px','important');
         menu.style.setProperty('right',Math.max(8,window.innerWidth-r.right)+'px','important');
        };
        placeMenu();
       });
       row.append(more);
      }
      list.append(row);
     });
    }
    search.addEventListener('input',renderRows);
    renderRows();
   }
   $('ownerChannelMembers').onclick=()=>showChannelPeople('members');
   $('ownerChannelAdmins').onclick=()=>showChannelPeople('admins');
   $('channelSubscribersBack').onclick=()=>{
    $('channelSubscribersScreen').classList.remove('show');
    $('channelSubscribersScreen').setAttribute('aria-hidden','true');
    document.body.classList.remove('texra-subscribers-open');
    applyBottomNavVisibility();
   };

  $('channelProfileCount').textContent=isChannelMember?(members||[]).length.toLocaleString('fa-IR')+' مشترک':'کانال عمومی';
  $('channelProfileLeave').querySelector('b').textContent=isChannelMember?'ترک کانال':'عضویت در کانال';
  $('channelProfileLeave').querySelector('span').textContent=isChannelMember?'⇥':'＋';
  $('channelProfileManage').classList.add('hidden');
  const {data:mediaRows,error:mediaError}=await client.from('messages').select('id,message_type,media_url,media_name,created_at').eq('conversation_id',chat.id).not('media_url','is',null).order('created_at',{ascending:false}).limit(90);
  const gallery=$('channelProfileGallery');gallery.replaceChildren();
  const validMedia=(mediaRows||[]).filter(m=>m.media_url&&!m.voice_once&&m.voice_expiry_seconds==null);
  const privatePaths=[...new Set(validMedia.filter(m=>!/^https?:\/\//i.test(m.media_url)).map(m=>m.media_url))];
  const signedMap=new Map();
  if(privatePaths.length){
   const {data:signedRows}=await client.storage.from('texra-private-media').createSignedUrls(privatePaths,3600);
   (signedRows||[]).forEach(item=>{if(item.path&&item.signedUrl)signedMap.set(item.path,item.signedUrl)});
  }
  const normalized=validMedia.map(m=>({...m,url:/^https?:\/\//i.test(m.media_url)?m.media_url:signedMap.get(m.media_url)})).filter(m=>m.url);
  const tabs=[...document.querySelectorAll('[data-channel-media-tab]')];
  function renderGallery(kind){
   tabs.forEach(t=>t.classList.toggle('active',t.dataset.channelMediaTab===kind));
   gallery.replaceChildren();
   const filtered=kind==='all'?normalized:normalized.filter(m=>kind==='links'?m.message_type==='link':kind==='music'?m.message_type==='audio':kind==='voices'?m.message_type==='voice':kind==='gifs'?m.message_type==='gif':false);
   if(!filtered.length){$('channelProfileMediaEmpty').textContent='هنوز محتوایی در این بخش منتشر نشده است.';return}
   $('channelProfileMediaEmpty').textContent='';
   filtered.forEach(m=>{
    const item=document.createElement('button');item.type='button';item.className='channel-profile-media-item';
    if((m.message_type||'').startsWith('image')){const img=document.createElement('img');img.src=m.url;img.alt=m.media_name||'تصویر کانال';img.loading='lazy';item.append(img)}
    else if(m.message_type==='video'){const video=document.createElement('video');video.src=m.url;video.muted=true;video.playsInline=true;item.append(video);const mark=document.createElement('span');mark.textContent='▶';mark.className='channel-media-play';item.append(mark)}
    else {const file=document.createElement('span');file.className='channel-media-file-icon';file.textContent=m.message_type==='audio'?'♫':'▤';const label=document.createElement('small');label.textContent=m.media_name|| (m.message_type==='audio'?'فایل صوتی':'فایل');item.append(file,label)}
    item.addEventListener('click',()=>{if(m.message_type==='video'){const v=document.createElement('video');v.src=m.url;v.controls=true;v.autoplay=true;v.playsInline=true;openChannelMediaViewer(v)}else if((m.message_type||'').startsWith('image')){const image=document.createElement('img');image.src=m.url;image.alt=m.media_name||'تصویر کانال';openChannelMediaViewer(image)}else window.open(m.url,'_blank','noopener')});
    gallery.append(item);
   });
  }
  renderGallery('all');
  tabs.forEach(t=>{t.onclick=()=>renderGallery(t.dataset.channelMediaTab)});
  $('channelProfileBack').onclick=closeChannelProfile;
  $('channelProfileMenu').onclick=()=>{const actions=['گزارش کانال','لغو'];const choice=prompt('گزینه موردنظر را وارد کن:\n1. گزارش کانال\n2. لغو');if(choice==='1')alert('گزارش کانال از بخش پشتیبانی قابل ثبت است.')};
  $('channelProfileMute').onclick=()=>{const muted=$('channelProfileMute').dataset.muted==='true';$('channelProfileMute').dataset.muted=String(!muted);$('channelProfileMuteLabel').textContent=muted?'بی‌صدا کردن':'فعال‌کردن صدا';$('channelProfileMute').classList.toggle('is-muted',!muted);try{localStorage.setItem('texra-muted-channel-'+chat.id,String(!muted))}catch(e){}};
  const isMuted=localStorage.getItem('texra-muted-channel-'+chat.id)==='true';
  $('channelProfileMute').dataset.muted=String(isMuted);$('channelProfileMuteLabel').textContent=isMuted?'فعال‌کردن صدا':'بی‌صدا کردن';$('channelProfileMute').classList.toggle('is-muted',isMuted);
  $('channelProfileShare').onclick=async()=>{const link=conversation.is_public&&conversation.username?location.origin+location.pathname+'?channel='+encodeURIComponent(conversation.username):conversation.invite_code?location.origin+location.pathname+'?invite='+encodeURIComponent(conversation.invite_code):'';if(!link){alert('لینک اشتراک‌گذاری برای این کانال در دسترس نیست.');return}try{if(navigator.share)await navigator.share({title:channelName,url:link});else{await navigator.clipboard.writeText(link);alert('لینک کانال کپی شد.')}}catch(e){if(e?.name!=='AbortError')prompt('لینک کانال:',link)}};
  $('channelProfileLeave').onclick=async()=>{if(!isChannelMember){if(!confirm('به این کانال عمومی ملحق شوی؟'))return;const {error}=await client.rpc('texra_join_public_channel',{p_conversation_id:chat.id});if(error){alert('عضویت در کانال ناموفق بود: '+error.message);return}await loadConversations();const joinedIndex=chats.findIndex(c=>c.id===chat.id);if(joinedIndex>=0){activeChat=joinedIndex;activeChatId=chats[joinedIndex].id}await openConversationInfo();return}if(!confirm('از این کانال خارج شوی؟'))return;const {error}=await client.rpc('texra_manage_conversation',{p_conversation_id:chat.id,p_action:'leave',p_target_user_id:null,p_value:null});if(error){alert('خروج از کانال ناموفق بود: '+error.message);return}closeChannelProfile();await loadConversations();renderChats()};
  $('channelProfileManage').onclick=()=>{closeChannelProfile();handleChatAction('manage')};
  $('channelProfileInviteQr').onclick=async()=>{const link=conversation.is_public&&conversation.username?location.origin+location.pathname+'?channel='+encodeURIComponent(conversation.username):conversation.invite_code?location.origin+location.pathname+'?invite='+encodeURIComponent(conversation.invite_code):'';if(!link){alert('لینک دعوت در دسترس نیست.');return}try{await navigator.clipboard.writeText(link);alert('لینک دعوت کپی شد.')}catch(e){prompt('لینک دعوت:',link)}};
  $('channelProfileScreen').querySelectorAll('[data-channel-profile-close]').forEach(b=>b.onclick=closeChannelProfile);
  return;
 }
 const content=$('utilityContent');$('utilityTitle').textContent='اطلاعات گروه';$('utilitySubtitle').textContent='اعضا، مشخصات و پیوند دعوت';content.innerHTML='<div class="utility-empty">در حال دریافت اطلاعات...</div>';$('utilityOverlay').classList.add('show');applyBottomNavVisibility();
 const {data:conversation,error}=await client.from('conversations').select('id,title,conversation_type,description,username,is_public,invite_code,avatar_url,created_by').eq('id',chat.id).maybeSingle();
 if(error||!conversation){content.textContent='دریافت اطلاعات گفتگو ناموفق بود: '+(error?.message||'گفتگو پیدا نشد.');return}
 const {data:members,error:membersError}=await client.from('conversation_members').select('user_id,role,joined_at').eq('conversation_id',chat.id).order('joined_at',{ascending:true});
 if(membersError){content.textContent='دریافت اعضا ناموفق بود: '+membersError.message;return}
 const ids=(members||[]).map(m=>m.user_id);
 const {data:profiles,error:profilesError}=ids.length?await client.from('texra_profiles').select('user_id,username,display_name,avatar_url').in('user_id',ids):{data:[],error:null};
 if(profilesError){content.textContent='دریافت پروفایل اعضا ناموفق بود: '+profilesError.message;return}
 const profileMap=new Map((profiles||[]).map(p=>[p.user_id,p]));
 const myRole=(members||[]).find(m=>m.user_id===currentUser.id)?.role||'member';
 const heading=document.createElement('section');heading.className='utility-record';
 if(conversation.avatar_url){const avatar=document.createElement('img');avatar.src=conversation.avatar_url;avatar.alt='تصویر '+(conversation.title||chat.name);avatar.style.cssText='width:76px;height:76px;border-radius:22px;object-fit:cover;display:block;margin:0 auto 12px';heading.append(avatar)}
 const title=document.createElement('strong');title.textContent=conversation.title||chat.name;
 const desc=document.createElement('p');desc.textContent=conversation.description||'توضیحی برای این گفتگو ثبت نشده است.';
 const meta=document.createElement('small');meta.textContent='گروه · '+(members||[]).length+' عضو · '+(myRole==='owner'?'مالک':myRole==='admin'?'مدیر':'عضو');
 heading.append(title,desc,meta);content.replaceChildren(heading);
 const membersHeading=document.createElement('div');membersHeading.className='creation-section-title';membersHeading.textContent='اعضای گروه';content.append(membersHeading);
 (members||[]).forEach(member=>{const profile=profileMap.get(member.user_id)||{},row=document.createElement('article');row.className='utility-record';const name=document.createElement('strong');name.textContent=profile.display_name||profile.username||'کاربر TEXRA';const detail=document.createElement('small');detail.textContent=(profile.username?'@'+profile.username+' · ':'')+(member.role==='owner'?'مالک':member.role==='admin'?'مدیر':'عضو');row.append(name,detail);content.append(row)});
}
function openChannelMediaViewer(node){
 const viewer=$('channelMediaViewer');viewer.replaceChildren();const close=document.createElement('button');close.type='button';close.className='channel-media-viewer-close';close.textContent='×';close.onclick=()=>{viewer.classList.remove('show');viewer.replaceChildren()};viewer.append(close,node);viewer.classList.add('show');
}
function closeChannelProfile(){const layer=$('channelProfileScreen');if(!layer)return;layer.classList.remove('show');document.body.classList.remove('texra-channel-profile-open');if(publicChannelProfileTempId){const tempId=publicChannelProfileTempId,index=chats.findIndex(c=>c.id===tempId&&c.isPublicProfilePreview);if(index>=0)chats.splice(index,1);if(activeChatId===tempId){activeChatId=publicChannelProfilePreviousId||null;activeChat=activeChatId?chats.findIndex(c=>c.id===activeChatId):-1;if(activeChat<0){activeChat=chats.length?Math.min(publicChannelProfilePreviousIndex,chats.length-1):-1;activeChatId=chats[activeChat]?.id||null}}else{activeChat=activeChatId?chats.findIndex(c=>c.id===activeChatId):-1;if(activeChat<0)activeChat=chats.length?0:-1;activeChatId=chats[activeChat]?.id||null}}publicChannelProfileTempId=null;publicChannelProfilePreviousIndex=-1;publicChannelProfilePreviousId=null}

function applyBottomNavVisibility(){
 const app=$('app'),nav=document.querySelector('.bottom-nav');
 if(currentUser&&document.body.dataset.loaded==='yes'){$('loginPage').classList.add('hidden');app.classList.remove('hidden')}
 if(!nav)return;
 const profile=$('profileModal');
 const profileVisible=!!profile?.classList.contains('show');
 const ownProfileRoot=profileVisible&&openedProfileIsMine&&!profile.classList.contains('profile-editing')&&$('profileEditor')?.classList.contains('hidden')&&$('channelPickerPanel')?.classList.contains('hidden');
 const allowedMainScreen=['chats','contacts','settings'].includes(app?.dataset.mainScreen||'');
 const onAllowedRoot=!profileVisible&&allowedMainScreen;
 const addContactOpen=!!$('addContactPage')?.classList.contains('show');
 const anySecondaryPage=addContactOpen||!!document.querySelector('.utility-overlay.show,.modal.show:not(#profileModal),.chat-options-overlay.show,.message-action-overlay.show,.message-dialog.show,[role=dialog].show:not(#profileModal)');
 const chatOpen=!!app?.classList.contains('mobile-chat')||!!app?.classList.contains('chat-screen-open');
 const show=!!app&&!app.classList.contains('hidden')&&(onAllowedRoot||ownProfileRoot)&&!anySecondaryPage&&!chatOpen;
 nav.style.setProperty('display',show?'grid':'none','important');
}
function setMainScreen(screen){const chatMode=screen==='chats';$('app').dataset.mainScreen=screen;const storyStack=$('chatStoryStack');const storyBar=storyStack?.closest('.texra-stories-bar');storyBar?.classList.toggle('has-stories',chatMode&&storyStack.childElementCount>0);$('chatList').style.display=chatMode?'block':'none';$('chatTop').style.display=chatMode?'block':'none';for(const [id,bottom] of [['storyCameraBtn',130],['newChatBtn',61]]){const button=$(id);if(!button)continue;for(const [prop,value] of Object.entries({width:'30px',height:'30px',minWidth:'30px',minHeight:'30px',maxWidth:'30px',maxHeight:'30px',right:'16px',left:'auto',position:'fixed',bottom:`calc(${bottom}px + env(safe-area-inset-bottom))`,padding:'0',margin:'0'}))button.style.setProperty(prop,value,'important');}const storyIcon=$('storyCameraBtn')?.querySelector('svg');if(storyIcon){storyIcon.style.setProperty('width','16px','important');storyIcon.style.setProperty('height','16px','important')}const plus=$('newChatBtn');if(plus){plus.style.setProperty('font-size','21px','important');plus.style.setProperty('line-height','1','important')}$('contactsScreen').classList.toggle('active',screen==='contacts');$('settingsScreen').classList.toggle('active',screen==='settings');document.querySelectorAll('.bottom-nav button').forEach(b=>b.classList.toggle('active',b.dataset.screen===screen));applyBottomNavVisibility()}
async function migrateLegacyContactsToCloud(){
 if(!currentUser?.id)return true;
 let ids=[],details={};
 try{ids=JSON.parse(localStorage.getItem('texra-contacts-'+currentUser.id)||'[]');if(!Array.isArray(ids))ids=[]}catch(e){ids=[]}
 try{details=JSON.parse(localStorage.getItem('texra-contact-details-'+currentUser.id)||'{}');if(!details||typeof details!=='object'||Array.isArray(details))details={}}catch(e){details={}}
 if(!ids.length)return true;
 const rows=ids.filter(id=>id&&id!==currentUser.id).map(id=>({owner_id:currentUser.id,contact_user_id:id,first_name:details[id]?.first_name||details[id]?.display_name||'مخاطب',last_name:details[id]?.last_name||''}));
 if(!rows.length)return true;
 const {error}=await client.from('texra_contacts').upsert(rows,{onConflict:'owner_id,contact_user_id'});
 if(error){console.warn('Legacy contacts migration failed',error);return false}
 try{localStorage.removeItem('texra-contacts-'+currentUser.id);localStorage.removeItem('texra-contact-details-'+currentUser.id)}catch(e){}
 return true;
}
async function renderContacts(query=''){
 const area=$('contactsList');if(!area||!currentUser?.id)return;
 area.innerHTML='<div style="padding:14px;color:#91a9c9;font-size:12px">در حال بارگذاری مخاطبین...</div>';
 await migrateLegacyContactsToCloud();
 const {data:contacts,error}=await client.from('texra_contacts').select('contact_user_id,first_name,last_name,created_at').eq('owner_id',currentUser.id).order('created_at',{ascending:false});
 if(error){area.textContent='دریافت مخاطبین ناموفق بود: '+error.message;return}
 const ids=(contacts||[]).map(c=>c.contact_user_id);
 let profiles=[];
 if(ids.length){const result=await client.from('texra_profiles').select('user_id,username,display_name,avatar_url').in('user_id',ids);if(result.error){area.textContent='دریافت اطلاعات مخاطبین ناموفق بود: '+result.error.message;return}profiles=result.data||[]}
 const byId=new Map(profiles.map(p=>[String(p.user_id),p]));
 const q=String(query||'').trim().toLowerCase();
 const saved=(contacts||[]).filter(c=>{const p=byId.get(String(c.contact_user_id))||{};const name=[c.first_name,c.last_name,p.display_name,p.username].filter(Boolean).join(' ').toLowerCase();return !q||name.includes(q)});
 area.innerHTML='';
 const heading=document.createElement('div');heading.className='screen-title';heading.textContent='مخاطبین ذخیره‌شده';area.append(heading);
 const addRow=(p,label,isSaved)=>{
  const b=document.createElement('button');b.className='contact-row';b.type='button';b.style.cssText='width:100%;text-align:right;background:transparent;border:0;color:inherit;cursor:pointer;display:flex;align-items:center;gap:12px;padding:10px 12px';
  const a=document.createElement('div');a.className='chat-avatar';if(p.avatar_url){a.style.backgroundImage='url("'+String(p.avatar_url).replace(/"/g,'%22')+'")';a.style.backgroundSize='cover';a.style.backgroundPosition='center';a.textContent=''}else a.textContent=(label||p.display_name||'👤').trim().slice(0,1)||'👤';
  const info=document.createElement('div'),n=document.createElement('strong'),u=document.createElement('small');n.textContent=label||p.display_name||'کاربر TEXRA';u.textContent='@'+(p.username||'');info.append(n,u);b.append(a,info);if(isSaved){const mark=document.createElement('span');mark.textContent='✓';mark.style.cssText='margin-right:auto;color:#229ed9';b.append(mark)}b.onclick=()=>openProfile(p.user_id);area.append(b);
 };
 if(saved.length){saved.forEach(c=>{const p=byId.get(String(c.contact_user_id));if(p)addRow(p,[c.first_name,c.last_name].filter(Boolean).join(' '),true)})}
 else {const empty=document.createElement('div');empty.style.cssText='padding:14px;color:#91a9c9;font-size:12px';empty.textContent=q?'مخاطب ذخیره‌شده‌ای با این عبارت پیدا نشد.':'هنوز مخاطبی ذخیره نکرده‌ای.';area.append(empty)}
 if(q.length>=2){
  const result=await client.rpc('texra_search_users',{p_query:query.trim()});
  const sep=document.createElement('div');sep.className='screen-title';sep.textContent='جستجوی کاربران';sep.style.marginTop='16px';area.append(sep);
  if(result.error){const err=document.createElement('div');err.textContent='خطا در جستجو: '+result.error.message;area.append(err)}
  else{
   const savedSet=new Set(ids.map(String));
   const matches=(result.data||[]).filter(p=>!savedSet.has(String(p.user_id)));
   if(!matches.length){const none=document.createElement('div');none.style.cssText='padding:10px;color:#91a9c9;font-size:12px';none.textContent='کاربر دیگری پیدا نشد.';area.append(none)}
   matches.forEach(p=>addRow(p,p.display_name||'کاربر TEXRA',false));
  }
 }
}
let contactSearchTimer=null;$('contactSearch')?.addEventListener('input',()=>{clearTimeout(contactSearchTimer);const q=$('contactSearch').value.trim();contactSearchTimer=setTimeout(()=>renderContacts(q),250)});
const persistentBottomNav=document.querySelector('#dashboardPanel>.bottom-nav');if(persistentBottomNav)persistentBottomNav.style.removeProperty('display');
document.querySelectorAll('.bottom-nav button').forEach(b=>b.addEventListener('click',()=>{
 const screen=b.dataset.screen;
 if($('profileModal')?.classList.contains('show'))closeProfile();
 $('app').classList.remove('mobile-chat','chat-screen-open');
 if(screen==='profile'){document.querySelectorAll('.bottom-nav button').forEach(navButton=>navButton.classList.toggle('active',navButton===b));if(currentUser)openProfile(currentUser.id);applyBottomNavVisibility();return}
 if(screen==='contacts')renderContacts();
 if(screen==='settings'){$('settingsName').textContent=$('profileName').textContent;$('settingsEmail').textContent=$('profileEmail').textContent;}
 setMainScreen(screen)
}));
$('settingsLogout').addEventListener('click',logout);
function readTexraAccountMeta(slot){try{const raw=localStorage.getItem('texra-account-meta-'+slot);return raw?JSON.parse(raw):null}catch(e){return null}}
function openTexraAccountManager(){
 const overlay=$('accountSwitchOverlay');if(!overlay)return;
 const list=$('accountSwitchList');list.replaceChildren();
 [{slot:'main',label:'حساب اول'},{slot:'second',label:'حساب دوم'}].forEach(entry=>{
  const meta=readTexraAccountMeta(entry.slot);
  const card=document.createElement('button');card.type='button';card.className='account-switch-item'+(entry.slot===ACTIVE_ACCOUNT_SLOT?' active':'');
  const avatar=document.createElement('span');avatar.className='account-switch-avatar';avatar.textContent=(meta?.name||entry.label||'T').trim().slice(0,1).toUpperCase();
  const copy=document.createElement('span');copy.className='account-switch-copy';
  const name=document.createElement('strong');name.textContent=meta?.name||entry.label;
  const detail=document.createElement('small');detail.textContent=meta?.email||(entry.slot==='second'?'برای افزودن، اینجا بزن':'حساب اصلی');
  copy.append(name,detail);
  const state=document.createElement('span');state.className='account-switch-state';state.textContent=entry.slot===ACTIVE_ACCOUNT_SLOT?'فعال':meta?'تعویض':'افزودن';
  card.append(avatar,copy,state);
  card.addEventListener('click',()=>{if(entry.slot===ACTIVE_ACCOUNT_SLOT){overlay.classList.remove('show');return}localStorage.setItem('texra-active-account',entry.slot);location.reload()});
  list.append(card);
 });
 const note=$('accountSwitchNote');
 if(note)note.textContent=readTexraAccountMeta('second')?'هر حساب نشست ورود مستقل خودش را دارد.':'با انتخاب حساب دوم، صفحه ورود باز می‌شود؛ ایمیل حساب دومت را وارد کن.';
 overlay.classList.add('show');
}
// Account-manager click is handled by the capture-phase listener near the top of this file.
$('accountSwitchClose')?.addEventListener('click',()=>$('accountSwitchOverlay').classList.remove('show'));
$('accountSwitchOverlay')?.addEventListener('click',e=>{if(e.target===$('accountSwitchOverlay'))$('accountSwitchOverlay').classList.remove('show')});
$('settingsWallpaper').addEventListener('click',openWallpaper);$('settingsSupport').addEventListener('click',()=>location.href='mailto:texra.ir@gmail.com?subject=TEXRA%20Support');
$('chatMoreBtn').addEventListener('click',openChatOptions);
$('chatOptionsOverlay').addEventListener('click',e=>{if(e.target===$('chatOptionsOverlay'))closeChatOptions()});
$('chatOptionsOverlay').querySelectorAll('[data-chat-action]').forEach(b=>b.addEventListener('click',()=>handleChatAction(b.dataset.chatAction)));
$('headerProfileHit').addEventListener('click',()=>{const c=activeConversation();if(c?.type==='personal'&&c.otherUserId)openProfile(c.otherUserId);else if(c&&(c.type==='groups'||c.type==='channels'))openConversationInfo()});
$('headerProfileHit').addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('headerProfileHit').click()}});
$('messageActionGrid').addEventListener('click',event=>{const button=event.target.closest('[data-action]');if(button)handleMessageAction(button.dataset.action)});
$('closeMessageActions').addEventListener('click',closeMessageActions);
$('messageActionOverlay').addEventListener('click',event=>{if(event.target===$('messageActionOverlay'))closeMessageActions()});
$('cancelMessageDialog').addEventListener('click',closeMessageDialog);
$('confirmMessageDialog').addEventListener('click',()=>{const fn=pendingMessageOperation;const option=$('messageDialogOption').checked;closeMessageDialog();if(fn)fn(option)});
$('cancelReply').addEventListener('click',()=>{replyTarget=null;$('replyPreview').classList.remove('show')});
renderChats();



/* TEXRA local backup: excludes authentication/session credentials. */
const TEXRA_BACKUP_VERSION=1;
function texraBackupAllowedKey(key){
 return key==='texra-theme'||key==='texra_wallpaper'||key==='texra-preview'||key==='texra-motion'||key==='texra-active-account'||/^texra-(draft|muted-channel|muted|contacts|contact-details|account-meta)-(main|second|[^]+)$/.test(key);
}
function texraBytesToBase64(bytes){
 let binary='';const chunk=0x8000;
 for(let i=0;i<bytes.length;i+=chunk)binary+=String.fromCharCode(...bytes.subarray(i,Math.min(i+chunk,bytes.length)));
 return btoa(binary);
}
async function texraBlobToBase64(blob){return texraBytesToBase64(new Uint8Array(await blob.arrayBuffer()))}
async function exportTexraLocalBackup(){
 const status=$('texraBackupStatus'),button=$('texraBackupExport');
 try{
  if(status)status.textContent='در حال آماده‌سازی فایل پشتیبان…';
  if(button)button.disabled=true;
  const local={};
  for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(key&&texraBackupAllowedKey(key))local[key]=localStorage.getItem(key)}
  const db=await openTexraStickerDb();
  const records=await new Promise((resolve,reject)=>{const tx=db.transaction('items','readonly'),req=tx.objectStore('items').getAll();req.onsuccess=()=>resolve(req.result||[]);req.onerror=()=>reject(req.error)});
  db.close();
  const stickers=[];
  for(const item of records){
   if(!item||!['pack','sticker'].includes(item.kind))continue;
   const clean={id:String(item.id||''),kind:item.kind,name:String(item.name||'').slice(0,100),createdAt:Number(item.createdAt)||0};
   if(item.packId)clean.packId=String(item.packId);
   if(item.blob instanceof Blob)clean.blob={type:item.blob.type||'application/octet-stream',data:await texraBlobToBase64(item.blob)};
   stickers.push(clean);
  }
  const payload={app:'TEXRA',backupVersion:TEXRA_BACKUP_VERSION,createdAt:new Date().toISOString(),local,stickers};
  const blob=new Blob([JSON.stringify(payload)],{type:'application/json'});
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download='TEXRA-backup-'+new Date().toISOString().slice(0,10)+'.json';
  document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
  if(status)status.textContent='فایل پشتیبان ساخته شد. آن را در جای امن نگه دار.';
 }catch(error){console.error('TEXRA backup export:',error);if(status)status.textContent='ساخت پشتیبان ناموفق بود. فضای ذخیره‌سازی را بررسی کن.'}
 finally{if(button)button.disabled=false}
}
async function importTexraLocalBackup(file){
 const status=$('texraBackupStatus');
 if(!file)return;
 try{
  if(file.size>35*1024*1024)throw new Error('فایل پشتیبان بیش از حد بزرگ است.');
  const payload=JSON.parse(await file.text());
  if(payload?.app!=='TEXRA'||payload?.backupVersion!==TEXRA_BACKUP_VERSION||!payload.local||typeof payload.local!=='object'||!Array.isArray(payload.stickers))throw new Error('ساختار فایل پشتیبان معتبر نیست.');
  if(!confirm('اطلاعات محلی موجود با اطلاعات فایل پشتیبان ادغام می‌شوند. ادامه می‌دهی؟'))return;
  if(status)status.textContent='در حال بازیابی اطلاعات…';
  for(const [key,value] of Object.entries(payload.local)){
   if(texraBackupAllowedKey(key)&&typeof value==='string')localStorage.setItem(key,value);
  }
  const db=await openTexraStickerDb();
  await new Promise((resolve,reject)=>{
   const tx=db.transaction('items','readwrite'),store=tx.objectStore('items');
   for(const item of payload.stickers){
    if(!item||!['pack','sticker'].includes(item.kind)||typeof item.id!=='string'||!item.id||item.id.length>160)continue;
    const record={id:item.id,kind:item.kind,name:String(item.name||'').slice(0,100),createdAt:Number(item.createdAt)||Date.now()};
    if(item.kind==='sticker'){
     if(!item.blob||typeof item.blob.data!=='string'||item.blob.data.length>12*1024*1024)continue;
     const binary=atob(item.blob.data),bytes=new Uint8Array(binary.length);
     for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
     record.blob=new Blob([bytes],{type:String(item.blob.type||'image/png').slice(0,100)});
     record.packId=String(item.packId||'default');
    }
    store.put(record);
   }
   tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('بازیابی ناموفق بود.'));
  });
  db.close();
  if(status)status.textContent='بازیابی انجام شد. برای اعمال همه تنظیمات، TEXRA را یک‌بار ببند و دوباره باز کن.';
 }catch(error){console.error('TEXRA backup import:',error);if(status)status.textContent=error.message==='فایل پشتیبان بیش از حد بزرگ است.'?error.message:'خواندن یا بازیابی فایل پشتیبان ناموفق بود.'}
}
$('texraBackupExport')?.addEventListener('click',exportTexraLocalBackup);
$('texraBackupImport')?.addEventListener('click',()=>$('texraBackupFile')?.click());
$('texraBackupFile')?.addEventListener('change',async event=>{const file=event.target.files?.[0];await importTexraLocalBackup(file);event.target.value=''});

/* Telegram-inspired profile and settings interactions */
(function initTelegramInspiredUI(){
 const applyTheme=(theme)=>{
  const chosen=theme==='system'?(window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):theme;
  document.documentElement.dataset.texraTheme=chosen;
  document.querySelectorAll('[data-theme-choice]').forEach(b=>b.classList.toggle('active',b.dataset.themeChoice===theme));
  try{localStorage.setItem('texra-theme',theme)}catch(e){}
 };
 let savedTheme='light';try{savedTheme=localStorage.getItem('texra-theme')||'light'}catch(e){}
 applyTheme(savedTheme);
 document.querySelectorAll('[data-theme-choice]').forEach(b=>b.addEventListener('click',()=>applyTheme(b.dataset.themeChoice)));
 const savedPreview=(()=>{try{return localStorage.getItem('texra-preview')!=='false'}catch(e){return true}})();
 const savedMotion=(()=>{try{return localStorage.getItem('texra-motion')!=='false'}catch(e){return true}})();
 const preview=$('settingPreviewToggle'),motion=$('settingMotionToggle');
 if(preview){preview.checked=savedPreview;preview.addEventListener('change',()=>{try{localStorage.setItem('texra-preview',String(preview.checked))}catch(e){}})}
 if(motion){motion.checked=savedMotion;motion.addEventListener('change',()=>{document.documentElement.classList.toggle('reduce-texra-motion',!motion.checked);try{localStorage.setItem('texra-motion',String(motion.checked))}catch(e){}});document.documentElement.classList.toggle('reduce-texra-motion',!savedMotion)}
 document.querySelectorAll('[data-setting]').forEach(btn=>btn.addEventListener('click',()=>{
  const labels={profile:'ویرایش پروفایل',privacy:'حریم خصوصی و امنیت',devices:'دستگاه‌ها',data:'داده و حافظه',language:'زبان'};
  const key=btn.dataset.setting;
  if(key==='profile'){if(currentUser)openProfile(currentUser.id);return}

  if(key==='privacy'){openTexraPrivacySettings();return}
  if(key==='devices'){openTexraDeviceSettings();return}
  const notes={};
  alert(labels[key]+'\n'+(notes[key]||''));
 }));

function getTexraCurrentDeviceLabel(){
 const ua=navigator.userAgent||'',platform=navigator.userAgentData?.platform||navigator.platform||'';
 let os='دستگاه ناشناس';
 if(/Android/i.test(ua))os='Android';
 else if(/iPhone|iPad|iPod/i.test(ua))os='iOS';
 else if(/Windows/i.test(ua)||/Win/i.test(platform))os='Windows';
 else if(/Mac OS|Macintosh/i.test(ua)||/Mac/i.test(platform))os='macOS';
 else if(/Linux/i.test(ua)||/Linux/i.test(platform))os='Linux';
 let browser='مرورگر';
 if(/Edg\//i.test(ua))browser='Microsoft Edge';
 else if(/Firefox\//i.test(ua))browser='Firefox';
 else if(/SamsungBrowser\//i.test(ua))browser='Samsung Internet';
 else if(/Chrome\//i.test(ua)&&!/Edg\//i.test(ua))browser='Google Chrome';
 else if(/Safari\//i.test(ua)&&!/Chrome\//i.test(ua))browser='Safari';
 return {os,browser};
}
function openTexraDeviceSettings(){
 const overlay=$('deviceSettingsOverlay');if(!overlay||!currentUser?.id)return;
 const info=getTexraCurrentDeviceLabel();
 $('deviceCurrentName').textContent=info.os+' · '+info.browser;
 $('deviceCurrentDetails').textContent='نشست فعلی این حساب در این مرورگر';
 $('deviceActionStatus').textContent='فهرست کامل دستگاه‌ها در API فعلی Supabase در دسترس نیست؛ بنابراین دستگاه‌های دیگر به‌صورت جداگانه نمایش داده نمی‌شوند.';
 $('deviceSignOutOthersBtn').disabled=false;
 $('deviceSignOutOthersBtn').textContent='خروج از سایر دستگاه‌ها';
 overlay.classList.add('show');overlay.setAttribute('aria-hidden','false');
}
$('deviceSettingsClose')?.addEventListener('click',()=>{
 const overlay=$('deviceSettingsOverlay');overlay?.classList.remove('show');overlay?.setAttribute('aria-hidden','true');
});
$('deviceSettingsOverlay')?.addEventListener('click',e=>{
 if(e.target?.id==='deviceSettingsOverlay'){e.currentTarget.classList.remove('show');e.currentTarget.setAttribute('aria-hidden','true')}
});
$('deviceSignOutOthersBtn')?.addEventListener('click',async()=>{
 const button=$('deviceSignOutOthersBtn'),status=$('deviceActionStatus');
 if(!currentUser?.id||button.disabled)return;
 if(!confirm('از تمام دستگاه‌ها و مرورگرهای دیگر خارج شوی؟ دستگاه فعلی متصل می‌ماند.'))return;
 button.disabled=true;button.textContent='در حال خروج…';status.textContent='در حال پایان دادن به نشست‌های دیگر…';
 try{
  const {error}=await client.auth.signOut({scope:'others'});
  if(error)throw error;
  status.textContent='درخواست خروج از سایر نشست‌ها با موفقیت ثبت شد. ممکن است دسترسی نشست‌های قبلی تا پایان اعتبار توکن کوتاه‌مدت باقی بماند.';
  button.textContent='انجام شد';
 }catch(error){
  status.textContent='خروج از سایر دستگاه‌ها انجام نشد: '+(error?.message||'خطای نامشخص');
  button.disabled=false;button.textContent='تلاش دوباره';
 }
});

async function openTexraPrivacySettings(){
 if(!currentUser?.id)return;
 const overlay=$('privacySettingsOverlay');if(!overlay)return;
 const select=$('privacyLastSeenSelect'),readToggle=$('privacyReadReceiptsToggle'),typingToggle=$('privacyTypingToggle'),status=$('privacySaveStatus');
 if(status)status.textContent='در حال دریافت تنظیمات…';
 overlay.classList.add('show');overlay.setAttribute('aria-hidden','false');
 const {data,error}=await client.rpc('texra_get_own_privacy_settings');
 if(error){if(status)status.textContent='تنظیمات دریافت نشد: '+error.message;return}
 texraPrivacySettings={last_seen_visibility:data?.last_seen_visibility||'everyone',read_receipts_enabled:data?.read_receipts_enabled!==false,typing_enabled:data?.typing_enabled!==false};
 if(select)select.value=texraPrivacySettings.last_seen_visibility;
 if(readToggle)readToggle.checked=texraPrivacySettings.read_receipts_enabled;
 if(typingToggle)typingToggle.checked=texraPrivacySettings.typing_enabled;
 if(status)status.textContent='';
 await loadTexraBlockedUsers();
}
function closeTexraPrivacySettings(){
 const overlay=$('privacySettingsOverlay');overlay?.classList.remove('show');overlay?.setAttribute('aria-hidden','true');
}
async function saveTexraPrivacySettings(){
 if(!currentUser?.id)return;
 const select=$('privacyLastSeenSelect'),readToggle=$('privacyReadReceiptsToggle'),typingToggle=$('privacyTypingToggle'),status=$('privacySaveStatus');
 const visibility=select?.value==='nobody'?'nobody':'everyone';
 const readReceiptsEnabled=readToggle?!!readToggle.checked:true;
 const typingEnabled=typingToggle?!!typingToggle.checked:true;
 if(status)status.textContent='در حال ذخیره…';
 const next={...texraPrivacySettings,last_seen_visibility:visibility,read_receipts_enabled:readReceiptsEnabled,typing_enabled:typingEnabled};
 const {data,error}=await client.from('texra_profiles').update({privacy_settings:next}).eq('user_id',currentUser.id).select('user_id').maybeSingle();
 if(error||!data?.user_id){if(status)status.textContent='ذخیره انجام نشد؛ دوباره تلاش کن.';console.warn('[TEXRA Privacy] save failed:',error?.message);return}
 texraPrivacySettings=next;
 if(!readReceiptsEnabled){
  chats.filter(chat=>chat.type==='personal').forEach(chat=>{chat.otherLastReadAt=null;chat.otherReadReceiptsEnabled=false;(chat.messages||[]).forEach(message=>{if(message.mine)message.read=false})});
  if(activeConversation()?.type==='personal')renderMessages();
 }else if(activeConversation()?.type==='personal'){
  const activeId=activeConversation().id;
  await loadMessages(activeId);
 }
 if(!typingEnabled)await stopOwnTypingBroadcast();
 if(texraPresenceChannel&&document.visibilityState==='visible')await setOwnPresenceVisible(true);
 if(status)status.textContent='تنظیمات ذخیره شد ✓';
}
async function loadTexraBlockedUsers(){
 const list=$('privacyBlockedList');if(!list||!currentUser?.id)return;
 list.innerHTML='<div class="privacy-empty">در حال بارگذاری…</div>';
 const {data:rows,error}=await client.from('texra_user_blocks').select('blocked_id').eq('blocker_id',currentUser.id).order('created_at',{ascending:false});
 if(error){list.innerHTML='<div class="privacy-empty">فهرست مسدودشده‌ها دریافت نشد.</div>';return}
 blockedUserIds=new Set((rows||[]).map(row=>String(row.blocked_id)));
 if(!rows?.length){list.innerHTML='<div class="privacy-empty">هیچ کاربری را مسدود نکرده‌ای.</div>';return}
 const ids=rows.map(row=>row.blocked_id);
 const {data:profiles}=await client.from('texra_profiles').select('user_id,username,display_name,avatar_url').in('user_id',ids);
 const byId=new Map((profiles||[]).map(profile=>[String(profile.user_id),profile]));
 list.innerHTML=rows.map(row=>{
  const profile=byId.get(String(row.blocked_id))||{};
  const name=escapeHtml(profile.display_name||profile.username||'کاربر TEXRA');
  const username=profile.username?'@'+escapeHtml(profile.username):'';
  const avatar=profile.avatar_url?'<img src="'+escapeHtml(profile.avatar_url)+'" alt="">':escapeHtml((profile.display_name||'T').slice(0,1));
  return '<div class="privacy-blocked-user"><span class="privacy-blocked-avatar">'+avatar+'</span><span class="privacy-blocked-copy"><b>'+name+'</b><small>'+username+'</small></span><button type="button" data-privacy-unblock="'+row.blocked_id+'">رفع مسدودی</button></div>';
 }).join('');
}
$('privacySettingsClose')?.addEventListener('click',closeTexraPrivacySettings);
$('privacySettingsOverlay')?.addEventListener('click',event=>{if(event.target===$('privacySettingsOverlay'))closeTexraPrivacySettings()});
$('privacySaveBtn')?.addEventListener('click',saveTexraPrivacySettings);
$('privacyBlockedList')?.addEventListener('click',async event=>{
 const button=event.target.closest('[data-privacy-unblock]');if(!button||!currentUser?.id)return;
 const id=button.dataset.privacyUnblock;button.disabled=true;
 const {error}=await client.from('texra_user_blocks').delete().eq('blocker_id',currentUser.id).eq('blocked_id',id);
 if(error){button.disabled=false;alert('رفع مسدودی انجام نشد.');return}
 blockedUserIds.delete(String(id));await loadTexraBlockedUsers();
});

 const openEdit=()=>{if(currentUser&&openedProfileIsMine){const card=$('profileModal').querySelector('.profile-card');profileScrollBeforeEdit=card.scrollTop;$('profileEditor').classList.remove('hidden');$('profileModal').classList.add('profile-editing');card.scrollTop=0;$('profileSaveStatus').textContent='';applyBottomNavVisibility()}};
 $('profileEditTopBtn')?.addEventListener('click',openEdit);
 $('profileEditInfoBtn')?.addEventListener('click',openEdit);
 $('profileSetPhotoBtn')?.addEventListener('click',()=>{openEdit();$('editAvatarFile')?.click()});
 $('profileSettingsBtn')?.addEventListener('click',()=>{closeProfile();setMainScreen('settings')});
 function openProfileMusicSheet(){
 const audio=$('profileMusicAudio'),sheet=$('profileMusicSheet');if(!audio?.src||!sheet)return;
 $('profileMusicSheetTitle').textContent=$('profileMusicTitle').textContent||'موسیقی پروفایل';
 sheet.classList.add('show');sheet.style.cssText='display:flex!important;position:fixed!important;inset:0!important;z-index:100500!important;align-items:flex-end!important;justify-content:center!important;background:rgba(0,0,0,.55)!important;backdrop-filter:blur(7px)!important';
 sheet.setAttribute('aria-hidden','false');
 $('addProfileMusicBtn').classList.toggle('hidden',openedProfileIsMine);
 $('addProfileMusicBtn').textContent='افزودن به پروفایل';
 $('profileMusicSheetPlay').textContent=audio.paused?'▶':'Ⅱ';
}

function closeProfileMusicSheet(){
 const sheet=$('profileMusicSheet');sheet?.classList.remove('show');if(sheet)sheet.style.display='none';
 sheet?.setAttribute('aria-hidden','true');
}
$('profileMusicChip')?.addEventListener('click',async()=>{openProfileMusicSheet();const audio=$('profileMusicAudio');if(audio?.paused){try{await audio.play()}catch(e){showProfileToast('پخش موسیقی ممکن نشد: '+(e.message||'خطا'))}}});
$('profileMusicSheetClose')?.addEventListener('click',closeProfileMusicSheet);
$('profileMusicSheet')?.addEventListener('click',e=>{if(e.target===$('profileMusicSheet'))closeProfileMusicSheet()});
$('profileMusicSheetPlay')?.addEventListener('click',async()=>{const audio=$('profileMusicAudio');try{if(audio.paused)await audio.play();else audio.pause()}catch(e){showProfileToast('پخش موسیقی ممکن نشد')}});
$('profileMusicAudio')?.addEventListener('play',()=>{if($('profileMusicSheetPlay'))$('profileMusicSheetPlay').textContent='Ⅱ'});
$('profileMusicAudio')?.addEventListener('pause',()=>{if($('profileMusicSheetPlay'))$('profileMusicSheetPlay').textContent='▶'});
$('profileMusicAudio')?.addEventListener('timeupdate',()=>{const audio=$('profileMusicAudio'),seek=$('profileMusicSeek');if(!audio.duration)return;seek.value=String(audio.currentTime/audio.duration*100);$('profileMusicElapsed').textContent=formatMusicTime(audio.currentTime);$('profileMusicDuration').textContent=formatMusicTime(audio.duration)});
$('profileMusicSeek')?.addEventListener('input',e=>{const audio=$('profileMusicAudio');if(audio.duration)audio.currentTime=Number(e.target.value)/100*audio.duration});
function formatMusicTime(value){if(!Number.isFinite(value))return'0:00';const m=Math.floor(value/60),s=Math.floor(value%60);return m+':'+String(s).padStart(2,'0')}
$('addProfileMusicBtn')?.addEventListener('click',async()=>{
 const btn=$('addProfileMusicBtn'),audio=$('profileMusicAudio');
 if(openedProfileIsMine||!currentUser?.id||!openedProfile?.music_url)return;
 btn.disabled=true;btn.textContent='در حال افزودن…';
 try{
  const {error}=await client.from('texra_profiles').update({music_url:openedProfile.music_url,music_name:openedProfile.music_name||'موسیقی پروفایل',updated_at:new Date().toISOString()}).eq('user_id',currentUser.id);
  if(error)throw error;
  showProfileToast('آهنگ به پروفایل شما اضافه شد');
  btn.textContent='اضافه شد ✓';
 }catch(e){showProfileToast('افزودن آهنگ ناموفق بود: '+(e.message||'خطا'))}
 finally{btn.disabled=false}
});

 $('profileBackBtn')?.addEventListener('click',()=>{if($('profileModal').classList.contains('profile-editing'))returnToProfileView();else closeProfile()});
 const profileMoreMenu=$('profileMoreMenu');
 $('profileMoreBtn')?.addEventListener('click',e=>{e.stopPropagation();if(openedProfileIsMine)return;profileMoreMenu?.classList.toggle('hidden');});
 document.addEventListener('pointerdown',e=>{if(!profileMoreMenu?.contains(e.target)&&e.target!==$('profileMoreBtn'))profileMoreMenu?.classList.add('hidden')});
 $('profileRemoveContactBtn')?.addEventListener('click',()=>profileMoreMenu?.classList.add('hidden'),{capture:true});
 let profileChannelHoldTimer=null;
 const profileChannelCard=$('profileChannelSection'),profileChannelMenu=$('profileChannelContext');
 function hideProfileChannelMenu(){profileChannelMenu?.classList.add('hidden')}
 function showProfileChannelMenu(x,y){if(!openedProfileIsMine||!openedProfile?.channel_id)return;const w=profileChannelMenu.offsetWidth||92,h=profileChannelMenu.offsetHeight||48;profileChannelMenu.style.left=Math.max(8,Math.min(x,innerWidth-w-8))+'px';profileChannelMenu.style.top=Math.max(8,Math.min(y,innerHeight-h-8))+'px';profileChannelMenu.classList.remove('hidden')}
 profileChannelCard?.addEventListener('pointerdown',e=>{if(!openedProfileIsMine||!openedProfile?.channel_id)return;const x=e.clientX,y=e.clientY;profileChannelHoldTimer=setTimeout(()=>showProfileChannelMenu(x,y),520)});
 ['pointerup','pointercancel','pointerleave'].forEach(type=>profileChannelCard?.addEventListener(type,()=>{clearTimeout(profileChannelHoldTimer);profileChannelHoldTimer=null}));
 profileChannelCard?.addEventListener('contextmenu',e=>{if(!openedProfileIsMine||!openedProfile?.channel_id)return;e.preventDefault();showProfileChannelMenu(e.clientX,e.clientY)});
 document.addEventListener('pointerdown',e=>{if(!profileChannelMenu?.contains(e.target)&&!profileChannelCard?.contains(e.target))hideProfileChannelMenu()});
 $('removeProfileChannelFromCard')?.addEventListener('click',async e=>{e.stopPropagation();if(!openedProfileIsMine||!currentUser?.id||!openedProfile?.channel_id)return;const button=e.currentTarget;button.disabled=true;try{const {data,error}=await client.from('texra_profiles').update({channel_id:null,channel_name:null,channel_members:null,channel_last_post:null,updated_at:new Date().toISOString()}).eq('user_id',currentUser.id).select('user_id').maybeSingle();if(error)throw error;if(!data)throw new Error('اجازه حذف اتصال کانال وجود ندارد.');openedProfile={...openedProfile,channel_id:null,channel_name:null,channel_members:null,channel_last_post:null};$('profileChannelSection').classList.add('hidden');selectedProfileChannel=null;renderSelectedProfileChannel();hideProfileChannelMenu();showProfileToast('کانال از پروفایل حذف شد')}catch(err){showProfileToast('حذف کانال ناموفق بود: '+err.message)}finally{button.disabled=false}});

 $('copyProfileUsername')?.addEventListener('click',async()=>{const value=$('copyProfileUsername').dataset.username||'';if(!value||value==='@')return showProfileToast('شناسه‌ای برای کپی وجود ندارد');let copied=false;try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(value);copied=true}}catch(e){}if(!copied){try{const input=document.createElement('textarea');input.value=value;input.setAttribute('readonly','');input.style.cssText='position:fixed;opacity:0;left:-9999px';document.body.append(input);input.select();copied=document.execCommand('copy');input.remove()}catch(e){copied=false}}showProfileToast(copied?'کپی شد':'کپی کردن شناسه ممکن نشد')});
 function openAddContactPage(){
 if(!openedProfile?.user_id||openedProfileIsMine)return;
 const display=(openedProfile.display_name||'').trim();
 const parts=display.split(/\\s+/).filter(Boolean);
 const inferredFirst=parts.shift()||'';
 $('addContactFirstName').value=(openedProfile.first_name||inferredFirst).trim();
 $('addContactLastName').value=(openedProfile.last_name||parts.join(' ')).trim();
 $('addContactAvatar').textContent=($('addContactFirstName').value||'T').slice(0,1);
 $('addContactPage').classList.add('show');
 applyBottomNavVisibility();
 $('addContactFirstName').focus({preventScroll:true});
}
function closeAddContactPage(){$('addContactPage').classList.remove('show');applyBottomNavVisibility()}
$('profileContactToggle')?.addEventListener('click',openAddContactPage);
$('addContactBackBtn')?.addEventListener('click',closeAddContactPage);
$('addContactCancelBtn')?.addEventListener('click',closeAddContactPage);
$('addContactSaveBtn')?.addEventListener('click',async()=>{
 if(!openedProfile?.user_id||openedProfileIsMine||!currentUser?.id)return;
 const firstName=$('addContactFirstName').value.trim(),lastName=$('addContactLastName').value.trim();
 if(!firstName){$('addContactFirstName').focus();showProfileToast('لطفاً نام مخاطب را وارد کن');return}
 const {error}=await client.from('texra_contacts').upsert({owner_id:currentUser.id,contact_user_id:openedProfile.user_id,first_name:firstName,last_name:lastName},{onConflict:'owner_id,contact_user_id'});
 if(error){showProfileToast('ذخیره مخاطب ناموفق بود: '+error.message);return}
 closeAddContactPage();
 $('profileContactToggle').classList.add('hidden');
 $('profileRemoveContactBtn')?.classList.remove('hidden');
 showProfileToast('مخاطب در حساب TEXRA ذخیره شد');
 await loadConversations();
 if($('app').dataset.mainScreen==='contacts')await renderContacts($('contactSearch').value||'');
});
 $('profileCallBtn')?.addEventListener('click',()=>showProfileToast('تماس صوتی هنوز در TEXRA فعال نشده است'));
 $('profileMuteBtn')?.addEventListener('click',e=>{const b=e.currentTarget,muted=b.dataset.muted==='true',next=!muted;b.dataset.muted=String(next);b.classList.toggle('is-muted',next);const icon=b.querySelector('span');if(icon)icon.innerHTML=next?'<svg class="texra-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="m4 4 16 16"/></svg>':'<svg class="texra-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="m16 9 5 6m0-6-5 6"/></svg>';b.childNodes.forEach(n=>{if(n.nodeType===Node.TEXT_NODE)n.textContent=''});b.append(document.createTextNode(next?'لغو سکوت':'سکوت'));try{localStorage.setItem('texra-muted-'+(openedProfile?.user_id||''),String(next))}catch(e){}showProfileToast(next?'اعلان‌های این کاربر بی‌صدا شد':'سکوت این کاربر لغو شد')});
 $('profileNotificationsBtn')?.addEventListener('click',()=>showProfileToast('تنظیمات نوتیفیکیشن هنوز آماده نشده است'));
 $('profileBlockBtn')?.addEventListener('click',async()=>{
  const targetId=openedProfile?.user_id;
  if(!targetId||openedProfileIsMine||!currentUser?.id)return;
  profileMoreMenu?.classList.add('hidden');
  const {data:existing,error:lookupError}=await client.from('texra_user_blocks').select('blocked_id').eq('blocker_id',currentUser.id).eq('blocked_id',targetId).maybeSingle();
  if(lookupError){showProfileToast('وضعیت مسدودسازی دریافت نشد: '+lookupError.message);return}
  if(existing){
   if(!confirm('این کاربر از فهرست مسدودشده‌ها خارج شود؟'))return;
   const {error}=await client.from('texra_user_blocks').delete().eq('blocker_id',currentUser.id).eq('blocked_id',targetId);
   if(error){showProfileToast('رفع مسدودی انجام نشد: '+error.message);return}
   blockedUserIds.delete(String(targetId));
   $('profileBlockBtn').querySelector('b').textContent='مسدود کردن کاربر';
   showProfileToast('مسدودی کاربر برداشته شد');
   renderChats();renderMessages();
   return;
  }
  if(!confirm('این کاربر در حساب TEXRA مسدود شود؟'))return;
  const {error}=await client.from('texra_user_blocks').upsert({blocker_id:currentUser.id,blocked_id:targetId},{onConflict:'blocker_id,blocked_id'});
  if(error){showProfileToast('مسدودسازی انجام نشد: '+error.message);return}
  $('profileBlockBtn').querySelector('b').textContent='رفع مسدودی کاربر';
  blockedUserIds.add(String(targetId));
  renderChats();renderMessages();
  showProfileToast('کاربر در TEXRA مسدود شد');
 });
 $('profileRemoveContactBtn')?.addEventListener('click',async()=>{if(!openedProfile?.user_id||openedProfileIsMine||!currentUser?.id)return;const {error}=await client.from('texra_contacts').delete().eq('owner_id',currentUser.id).eq('contact_user_id',openedProfile.user_id);if(error)return showProfileToast('حذف مخاطب ناموفق بود: '+error.message);$('profileRemoveContactBtn').classList.add('hidden');$('profileContactToggle').classList.remove('hidden');$('profileContactToggle').querySelector('span').textContent='افزودن به مخاطبین';showProfileToast('از مخاطبین حذف شد');await loadConversations();if($('app').dataset.mainScreen==='contacts')await renderContacts($('contactSearch').value||'')});
 $('profileReportBtn')?.addEventListener('click',e=>{
  e.preventDefault();
  e.stopPropagation();
  profileMoreMenu?.classList.add('hidden');
  const targetId=openedProfile?.user_id;
  if(!targetId||openedProfileIsMine){showProfileToast('پروفایل کاربر برای گزارش در دسترس نیست');return}
  openUserReportSheet({type:'user',id:targetId,name:openedProfile.display_name||openedProfile.username||targetId});
 });
 $('userReportOverlay')?.addEventListener('click',e=>{if(e.target===$('userReportOverlay'))closeUserReportSheet()});
 $('userReportClose')?.addEventListener('click',closeUserReportSheet);
 $('userReportChoices')?.addEventListener('click',async e=>{
  const button=e.target.closest('[data-report-reason]');if(!button||button.disabled)return;
  const target=pendingReportTarget;if(!target?.id||!currentUser?.id)return;
  const reason=button.dataset.reportReason;button.disabled=true;
  const isConversation=target.type==='conversation';
  const details=isConversation
   ? 'گزارش از '+(target.conversationType==='channels'?'کانال':'گروه')+': '+target.name+' · شناسه گفتگو: '+target.id
   : 'گزارش از پروفایل کاربر: '+target.name;
  const {error}=await client.from('texra_admin_reports').insert({reporter_id:currentUser.id,target_type:isConversation?'conversation':'user',target_id:target.id,reason:reason.slice(0,120),details});
  button.disabled=false;
  if(error){showProfileToast('ثبت گزارش انجام نشد: '+error.message);return}
  closeUserReportSheet();showProfileToast('گزارش برای بررسی مدیریت ارسال شد');
 });
 document.querySelectorAll('[data-profile-tab]').forEach(btn=>btn.addEventListener('click',()=>{document.querySelectorAll('[data-profile-tab]').forEach(tab=>tab.classList.toggle('active',tab===btn));if(btn.dataset.profileTab==='posts'){$('profileMediaEmpty').textContent='هنوز پستی منتشر نشده است.';return}const labels={media:'رسانه‌ای',files:'فایلی',links:'لینکی',sounds:'صدایی',gifs:'GIF'};$('profileMediaEmpty').textContent='مورد '+(labels[btn.dataset.profileTab]||'محتوایی')+' برای نمایش وجود ندارد.';}));

})();

/* TEXRA trilingual interface — persistent language preference */
(function initTexraLanguages(){
 const dictionaries={
 en:{'اعلان سرویس':'Service notifications','ارسال پیام سیستمی':'Send system message','اعلان‌های TEXRA':'TEXRA Notifications','گیرنده پیام':'Message recipient','انتخاب کاربر...':'Select a user...','متن پیام موردنظر را بنویس...':'Write your message...','ارسال از طرف اعلان‌های TEXRA':'Send as TEXRA Notifications','پیام دستی از طرف حساب رسمی «اعلان‌های TEXRA» ارسال می‌شود. فقط مالک اصلی به این بخش دسترسی دارد.':'Manual messages are sent from the official TEXRA Notifications account. Only the owner can access this section.','ابتدا گیرنده پیام را انتخاب کن.':'Select a recipient first.','متن پیام را وارد کن.':'Enter a message.','این پیام از طرف «اعلان‌های TEXRA» برای کاربر انتخاب‌شده ارسال شود؟':'Send this message to the selected user from TEXRA Notifications?','پیام با موفقیت از طرف اعلان‌های TEXRA ارسال شد.':'Message sent successfully from TEXRA Notifications.','به TEXRA خوش آمدی':'Welcome to TEXRA','مسیر ارتباطات جدید از اینجا آغاز می‌شود.':'A new way to connect starts here.','ارسال لینک ورود':'Send login link','خانه':'Home','گفتگوها':'Chats','مخاطبان':'Contacts','گروه‌ها':'Groups','کانال‌ها':'Channels','تنظیمات':'Settings','پس‌زمینه گفتگو':'Chat wallpaper','خروج از حساب':'Log out','در حال بارگذاری...':'Loading...','بیشتر':'More','استوری‌ها':'Stories','جستجو در گفتگوها...':'Search chats...','همه':'All','خوانده‌نشده':'Unread','جستجو با نام یا نام کاربری...':'Search by name or username...','حساب و تجربهٔ پیام‌رسانی خودت را مدیریت کن.':'Manage your account and messaging experience.','مشاهده و ویرایش پروفایل':'View and edit profile','مدیریت حساب‌ها':'Manage accounts','افزودن حساب دوم و جابه‌جایی بین حساب‌ها':'Add another account and switch between accounts','پنل مالک TEXRA':'TEXRA owner panel','مدیریت و نمای کلی سامانه':'System overview and management','باز کردن پنل':'Open panel','حساب و امنیت':'Account & security','ویرایش پروفایل':'Edit profile','نام، تصویر، شناسه و اطلاعات شخصی':'Name, photo, username and personal details','حریم خصوصی و امنیت':'Privacy & security','آخرین بازدید، نشست‌ها و مسدودشده‌ها':'Last seen, sessions and blocked users','دستگاه‌ها':'Devices','مدیریت نشست‌های فعال حساب':'Manage active account sessions','راهنما و پشتیبانی':'Help & support','ارتباط با پشتیبانی TEXRA':'Contact TEXRA support','ثبت درخواست و پیگیری پاسخ‌ها':'Submit a request and track replies','ترجیحات':'Preferences','زبان':'Language','زبان نمایش برنامه':'App display language','ظاهر برنامه':'Appearance','تم برنامه':'App theme','حالت نمایش TEXRA را انتخاب کن':'Choose your TEXRA appearance','روشن':'Light','تاریک':'Dark','سیستم':'System','پیش‌نمایش پیام':'Message preview','نمایش بخشی از پیام در اعلان':'Show part of a message in notifications','انیمیشن‌های رابط':'Interface animations','حرکت‌های ظریف در بخش‌های برنامه':'Subtle interface animations','انتخاب تصویر پس‌زمینه چت‌ها':'Choose a chat background','پشتیبانی TEXRA':'TEXRA Support','متن پیام':'Message','پیام بنویسید...':'Write a message...','عکس':'Photo','فایل':'File','موقعیت':'Location','ارسال پیام':'Send message','ضبط پیام صوتی':'Record voice message','بازگشت':'Back','مشاهده پروفایل':'View profile','گزینه‌های گفتگو':'Chat options','زبان برنامه':'App language','زبان دلخواهت را انتخاب کن':'Choose your preferred language','بستن':'Close','فارسی':'Persian','انگلیسی':'English','عربی':'Arabic'},
 ar:{'اعلان سرویس':'إشعارات الخدمة','ارسال پیام سیستمی':'إرسال رسالة نظام','اعلان‌های TEXRA':'إشعارات TEXRA','گیرنده پیام':'مستلم الرسالة','انتخاب کاربر...':'اختر مستخدماً...','متن پیام موردنظر را بنویس...':'اكتب رسالتك...','ارسال از طرف اعلان‌های TEXRA':'إرسال باسم إشعارات TEXRA','پیام دستی از طرف حساب رسمی «اعلان‌های TEXRA» ارسال می‌شود. فقط مالک اصلی به این بخش دسترسی دارد.':'تُرسل الرسائل اليدوية من حساب إشعارات TEXRA الرسمي. المالك فقط لديه صلاحية الوصول.','ابتدا گیرنده پیام را انتخاب کن.':'اختر المستلم أولاً.','متن پیام را وارد کن.':'أدخل نص الرسالة.','این پیام از طرف «اعلان‌های TEXRA» برای کاربر انتخاب‌شده ارسال شود؟':'هل تريد إرسال هذه الرسالة إلى المستخدم المحدد من حساب إشعارات TEXRA؟','پیام با موفقیت از طرف اعلان‌های TEXRA ارسال شد.':'تم إرسال الرسالة بنجاح من إشعارات TEXRA.','به TEXRA خوش آمدی':'مرحباً بك في TEXRA','مسیر ارتباطات جدید از اینجا آغاز می‌شود.':'طريق جديد للتواصل يبدأ من هنا.','ارسال لینک ورود':'إرسال رابط تسجيل الدخول','خانه':'الرئيسية','گفتگوها':'المحادثات','مخاطبان':'جهات الاتصال','گروه‌ها':'المجموعات','کانال‌ها':'القنوات','تنظیمات':'الإعدادات','پس‌زمینه گفتگو':'خلفية المحادثة','خروج از حساب':'تسجيل الخروج','در حال بارگذاری...':'جارٍ التحميل...','بیشتر':'المزيد','استوری‌ها':'الحالات','جستجو در گفتگوها...':'البحث في المحادثات...','همه':'الكل','خوانده‌نشده':'غير مقروءة','جستجو با نام یا نام کاربری...':'البحث بالاسم أو اسم المستخدم...','حساب و تجربهٔ پیام‌رسانی خودت را مدیریت کن.':'إدارة حسابك وتجربة المراسلة.','مشاهده و ویرایش پروفایل':'عرض الملف الشخصي وتعديله','مدیریت حساب‌ها':'إدارة الحسابات','افزودن حساب دوم و جابه‌جایی بین حساب‌ها':'إضافة حساب آخر والتبديل بين الحسابات','پنل مالک TEXRA':'لوحة مالك TEXRA','مدیریت و نمای کلی سامانه':'إدارة النظام ونظرة عامة','باز کردن پنل':'فتح اللوحة','حساب و امنیت':'الحساب والأمان','ویرایش پروفایل':'تعديل الملف الشخصي','نام، تصویر، شناسه و اطلاعات شخصی':'الاسم والصورة والمعرّف والمعلومات الشخصية','حریم خصوصی و امنیت':'الخصوصية والأمان','آخرین بازدید، نشست‌ها و مسدودشده‌ها':'آخر ظهور والجلسات والمحظورون','دستگاه‌ها':'الأجهزة','مدیریت نشست‌های فعال حساب':'إدارة جلسات الحساب النشطة','راهنما و پشتیبانی':'المساعدة والدعم','ارتباط با پشتیبانی TEXRA':'التواصل مع دعم TEXRA','ثبت درخواست و پیگیری پاسخ‌ها':'إرسال طلب ومتابعة الردود','ترجیحات':'التفضيلات','زبان':'اللغة','زبان نمایش برنامه':'لغة عرض التطبيق','ظاهر برنامه':'المظهر','تم برنامه':'سمة التطبيق','حالت نمایش TEXRA را انتخاب کن':'اختر مظهر TEXRA','روشن':'فاتح','تاریک':'داكن','سیستم':'النظام','پیش‌نمایش پیام':'معاينة الرسائل','نمایش بخشی از پیام در اعلان':'عرض جزء من الرسالة في الإشعارات','انیمیشن‌های رابط':'حركات الواجهة','حرکت‌های ظریف در بخش‌های برنامه':'حركات بسيطة في التطبيق','انتخاب تصویر پس‌زمینه چت‌ها':'اختر خلفية للمحادثات','پشتیبانی TEXRA':'دعم TEXRA','پیام بنویسید...':'اكتب رسالة...','عکس':'صورة','فایل':'ملف','موقعیت':'الموقع','ارسال پیام':'إرسال الرسالة','ضبط پیام صوتی':'تسجيل رسالة صوتية','بازگشت':'رجوع','مشاهده پروفایل':'عرض الملف الشخصي','گزینه‌های گفتگو':'خيارات المحادثة','زبان برنامه':'لغة التطبيق','زبان دلخواهت را انتخاب کن':'اختر لغتك المفضلة','بستن':'إغلاق','فارسی':'الفارسية','انگلیسی':'الإنجليزية','عربی':'العربية'}
 };
 Object.assign(dictionaries.en,{"مخاطبین":"Contacts","پروفایل":"Profile","● آنلاین":"● Online","رفع مسدود کاربر":"Unblock user","با فعال کردن این دکمه، مخاطب فقط یک‌بار می‌تواند به ویس گوش بدهد.":"With this enabled, the recipient can play the voice message only once.","برای لغو کردن، نوار را بکشید":"Drag the bar to cancel","ایموجی":"Emoji","استیکر":"Stickers","پک‌های استیکر من":"My sticker packs","پک‌ها روی همین دستگاه ذخیره می‌شوند":"Packs are stored on this device","＋ پک جدید":"＋ New pack","＋ استیکر":"＋ Sticker","در حال بارگذاری پک‌ها…":"Loading sticker packs…","GIFهای متحرک":"Animated GIFs","فایل GIF یا ویدیوی کوتاهت را انتخاب کن تا در گفتگو ارسال شود.":"Choose a GIF file or short video to send in the chat.","انتخاب GIF از گوشی":"Choose GIF from phone","بی‌صدا کردن":"Mute","پنل مالک":"Owner panel","مدیریت مرکزی و نظارت بر سامانه":"Central system management and monitoring","در حال آماده‌سازی پنل مدیریت...":"Preparing admin panel...","نمای کلی":"Overview","کاربران":"Users","گزارش‌ها":"Reports","تیک آبی کانال‌ها":"Channel verification","تیک آبی کاربران":"User verification","بازدیدکنندگان پروفایل":"Profile visitors","وضعیت کلی برنامه":"App status","↻ تازه‌سازی":"↻ Refresh","حساب‌های ثبت‌شده":"Registered accounts","پیام‌ها":"Messages","گزارش‌های باز":"Open reports","حساب‌های مسدود":"Blocked accounts","اتصال پایگاه داده":"Database connection","در حال بررسی...":"Checking...","آخرین فعالیت‌های مدیریتی":"Recent admin activity","در حال دریافت...":"Loading...","در حال دریافت کاربران...":"Loading users...","در حال دریافت گفتگوها...":"Loading conversations...","وضعیت گزارش‌ها":"Report status","همه گزارش‌ها":"All reports","باز":"Open","در حال بررسی":"Under review","رسیدگی‌شده":"Resolved","ردشده":"Rejected","در حال دریافت گزارش‌ها...":"Loading reports...","فهرست حساب‌هایی که پروفایل مالک را مشاهده کرده‌اند. فقط بازدیدکنندگان واردشده ثبت می‌شوند.":"Accounts that viewed the owner's profile. Only signed-in visitors are recorded.","برای دریافت فهرست، تازه‌سازی را بزن.":"Tap refresh to load the list.","این گزینه‌ها در سطح سرور ذخیره می‌شوند و تغییرشان روی تمام کاربران اثر دارد.":"These settings are stored on the server and affect all users.","در حال دریافت تنظیمات...":"Loading settings...","گزارش":"Report","این کاربر چه مشکلی دارد؟":"What is the issue with this user?","به این کاربر علاقه ندارم":"I don't want to see this user","کودک‌آزاری":"Child abuse","خشونت":"Violence","کالاها و خدمات غیر مجاز":"Prohibited goods and services","محتوای بزرگسالان غیر مجاز":"Prohibited adult content","داده‌های شخصی":"Personal data","کلاهبرداری یا تقلب":"Scam or fraud","حق تکثیر":"Copyright","هرزنامه":"Spam","دیگر":"Other","مسدود کردن کاربر":"Block user","حذف گفتگو برای خودم":"Delete chat for me","حذف گفتگو برای هر دو نفر":"Delete chat for both","گزارش گروه / کانال":"Report group / channel","ساخت نظرسنجی":"Create poll","مدیریت گروه / کانال":"Manage group / channel","ظاهر فضای گفتگوی خودت رو انتخاب کن.":"Choose your chat appearance.","کره زمین آبی TEXRA":"TEXRA blue planet","فضای ستاره‌ای":"Starfield","تیره ساده":"Plain dark","عملیات پیام":"Message actions","حذف":"Delete","کپی":"Copy","فوروارد":"Forward","پاسخ":"Reply","ویرایش":"Edit","سنجاق":"Pin","ذخیره":"Save","واکنش":"React","تأیید عملیات":"Confirm action","برای هر دو نفر":"For both people","انصراف":"Cancel","تأیید":"Confirm","بخش‌های بیشتر":"More sections","فضای شخصی TEXRA":"TEXRA personal space","نام کانال":"Channel name","مدیریت کانال":"Manage channel","اشتراک‌گذاری":"Share","مشترکین":"Subscribers","مدیران":"Admins","تنظیمات کانال":"Channel settings","به اشتراک‌گذاری":"Share","ترک کانال":"Leave channel","ترک گروه / کانال":"Leave group / channel","حذف دائمی گروه / کانال":"Permanently delete group / channel","برای حذف دائمی":"To permanently delete","نام واردشده با نام":"The entered name does not match the","توضیحات کانال":"Channel description","لینک دعوت":"Invite link","رسانه‌ها":"Media","لینک‌ها":"Links","موزیک‌ها":"Music","صداها":"Audio","گیف‌ها":"GIFs","هنوز محتوایی منتشر نشده است.":"No content has been published yet.","حساب‌های ذخیره‌شده روی این دستگاه":"Accounts saved on this device","افزودن مخاطب":"Add contact","نام مخاطب را بررسی کن؛ می‌توانی همین‌جا آن را تغییر بدهی.":"Check the contact name; you can edit it here.","نام":"First name","نام خانوادگی":"Last name","ذخیره مخاطب":"Save contact","اطلاعات پروفایل":"Profile information","حذف کاربر":"Delete user","برای دیدن کامل عکس روی عکس کلیک کن":"Click the photo to view it in full","مالک تکسرا":"TEXRA owner","● وضعیت در دسترس نیست":"● Status unavailable","افزودن به مخاطبین":"Add to contacts","تماس":"Call","تنظیم عکس":"Set photo","ویرایش اطلاعات":"Edit information","کانال":"Channel","هنوز کانالی به این پروفایل متصل نشده است.":"No channel is linked to this profile yet.","شماره تلفن":"Phone number","نمایش داده نمی‌شود":"Not shown","تاریخ تولد":"Birthday","بیوگرافی":"Bio","بیو ندارد":"No bio","نام کاربری":"Username","پست‌ها":"Posts","فایل‌ها":"Files","GIFها":"GIFs","رسانه‌ای برای نمایش وجود ندارد.":"No media to display.","گروه‌های مشترک":"Shared groups","تنظیمات نوتیفیکیشن":"Notification settings","موسیقی پروفایل":"Profile music","هنوز موسیقی‌ای برای این پروفایل انتخاب نشده است.":"No profile music has been selected yet.","ویرایش پروفایل من":"Edit my profile","نام نمایشی":"Display name","کانال متصل به پروفایل":"Channel linked to profile","هنوز کانالی انتخاب نشده است":"No channel selected yet","＋ افزودن کانال":"＋ Add channel","حذف اتصال":"Remove link","درباره من":"About me","تصویر پروفایل":"Profile picture","پس‌زمینه قاب عکس":"Avatar background","موسیقی پروفایل از گوشی":"Profile music from phone","ذخیره تغییرات":"Save changes","‹ بازگشت":"‹ Back","انتخاب کانال من":"Choose my channel","فقط کانال‌هایی نمایش داده می‌شوند که خودت ساخته‌ای.":"Only channels you created are shown.","عکس پروفایل":"Profile photo","موسیقی پروفایل TEXRA":"TEXRA profile music","افزودن به پروفایل":"Add to profile","این دستگاه":"This device","نشست فعلی حساب":"Current account session","همین حالا فعال":"Active now","فعلی":"Current","نشست‌های دیگر":"Other sessions","خروج از سایر دستگاه‌ها":"Sign out other devices","ذخیره تنظیمات":"Save settings","هیچ‌کس":"Nobody","ارسال و نمایش رسید خواندن":"Send and show read receipts","وضعیت تایپ کردن":"Typing status","نمایش وضعیت تایپ من":"Show my typing status","کاربران مسدودشده":"Blocked users","افرادی که مسدود کرده‌ای و می‌توانی رفع مسدودی کنی.":"People you've blocked; you can unblock them here.","در حال بارگذاری…":"Loading…","پیام صوتی":"Voice message","پخش پیام صوتی":"Play voice message","این ویس حذف شده است":"This voice message was deleted","این ویس قبلاً پخش شده و حذف شده است.":"This voice message was already played and deleted.","زمان پخش این ویس تمام شده است.":"This voice message has expired.","این ویس در دسترس نیست.":"This voice message is unavailable.","این ویس فقط یک بار پخش می‌شود":"This voice message can be played only once","توقف پخش":"Stop playback","پخش ویس ممکن نشد.":"Couldn't play voice message.","بازدید":"Views","خوانده‌شده":"Read","ارسال‌شده":"Sent","ویرایش‌شده":"Edited","📌 سنجاق‌شده":"📌 Pinned","در حال ارسال فایل":"Sending file","در حال ثبت پیام...":"Sending message...","در حال بارگذاری":"Loading","لغو بارگذاری":"Cancel upload","پیام شما:":"Your message:","پیام:":"Message:","متن پیام کپی شد.":"Message text copied.","کپی خودکار در این مرورگر در دسترس نیست.":"Automatic copy isn't available in this browser.","ایموجی واکنش را وارد کن:":"Enter a reaction emoji:","پیام ذخیره‌شده":"Saved message","پیام به گفتگوی پیام‌های ذخیره‌شده اضافه شد.":"Message added to Saved Messages.","متن جدید پیام را وارد کن:":"Enter the new message text:","حذف پیام":"Delete message","حذف برای هر دو نفر":"Delete for both","سنجاق پیام":"Pin message","این پیام سنجاق شود؟":"Pin this message?","هنوز پیامی ارسال نشده":"No messages have been sent yet","پیام‌های ذخیره‌شده":"Saved Messages","گفتگوی جدید":"New chat","گفتگوی خصوصی":"Private chat","اتصال برقرار نشد؛ دوباره تلاش کن.":"Connection failed; try again.","این گروه یا کانال چه مشکلی دارد؟":"What is the issue with this group or channel?","اول یک گفتگو را باز کن.":"Open a conversation first.","مدیریت اعضا و تنظیمات فقط برای گروه‌ها و کانال‌هاست.":"Member and settings management is only available for groups and channels.","فقط مالک یا مدیر می‌تواند این بخش را مدیریت کند.":"Only the owner or an admin can manage this section.","تغییر نام":"Change name","ویرایش توضیحات":"Edit description","تغییر عمومی/خصوصی":"Change public/private","افزودن عضو با شناسه":"Add member by username","تعیین مدیر":"Set admin","حذف عضو با شناسه":"Remove member by username","ساخت موضوع":"Create topic","ساخت لینک دعوت":"Create invite link","مدیریت":"Manage","نام جدید:":"New name:","توضیحات:":"Description:","کانال عمومی باشد؟":"Make channel public?","شناسه کاربر را وارد کن (بدون @):":"Enter username (without @):","عنوان موضوع:":"Topic title:","تغییرات ذخیره شد.":"Changes saved.","سؤال نظرسنجی را وارد کن:":"Enter poll question:","گزینه‌ها را با ویرگول جدا کن (حداقل ۲ گزینه):":"Separate options with commas (at least 2):","این کاربر در حساب TEXRA مسدود شود؟":"Block this user on TEXRA?","کاربر در حساب TEXRA مسدود شد.":"User blocked on TEXRA.","گفتگو برای هر دو طرف حذف شد.":"Conversation deleted for both people.","گفتگو از حساب شما حذف شد.":"Conversation deleted from your account.","فعال‌کردن اعلان‌ها":"Enable notifications","اخطار مدیریت TEXRA":"TEXRA admin notice","با موفقیت به گفتگو پیوستی. ✨":"You joined the conversation. ✨","حساب تأییدشده":"Verified account","مالک تأییدشده TEXRA":"Verified TEXRA owner","کاربر پیدا نشد":"User not found","بیوگرافی من":"My bio","حساب پشتیبانی رسمی":"Official support account","پشتیبانی رسمی TEXRA":"Official TEXRA Support","پخش":"Play","حجم تصویر باید حداکثر 5 مگابایت باشد.":"Image size must be 5 MB or less.","حجم موسیقی باید حداکثر 15 مگابایت باشد.":"Music size must be 15 MB or less.","در حال ذخیره...":"Saving...","نام نمایشی باید حداقل ۲ حرف باشد.":"Display name must be at least 2 characters.","لطفاً یک فایل صوتی معتبر انتخاب کن.":"Please choose a valid audio file.","پروفایل با موفقیت ذخیره شد.":"Profile saved successfully.","هنوز توضیحی نوشته نشده است.":"No description has been added yet.","تغییر کانال":"Change channel","جدید":"New","پاسخ داده‌شده":"Replied","بسته‌شده":"Closed","حساب کاربری":"Account","گزارش خطا":"Bug report","امنیت":"Security","پیشنهاد":"Suggestion","سایر":"Other","ارتباط با مرکز پشتیبانی برقرار نشد.":"Couldn't connect to support center.","فیلتر وضعیت":"Status filter","تازه‌سازی":"Refresh","بازگشت":"Back","وضعیت گزارش":"Report status","هنوز درخواستی ثبت نکرده‌ای.":"You haven't submitted a request yet.","درخواست":"Request","درخواست پشتیبانی":"Support request","در حال دریافت درخواست‌ها...":"Loading requests...","فهرست درخواست‌های کاربران به‌روز شد.":"User request list updated.","درخواست‌های تو به‌روز شد.":"Your requests updated.","در حال باز کردن درخواست...":"Opening request...","پشتیبانی":"Support","شما":"You","درخواست باز شد.":"Request opened.","در حال ارسال...":"Sending...","ارسال درخواست":"Submit request","وضعیت درخواست تغییر کرد.":"Request status changed.","گزارش بدون عنوان":"Untitled report","گروه یا کانال":"Group or channel","گزارش‌دهنده:":"Reporter:","شناسه مورد گزارش‌شده:":"Reported item ID:","ثبت وضعیت":"Save status","گزارش‌ها به‌روز شدند.":"Reports updated.","ابتدا وارد حساب TEXRA شو.":"Sign in to TEXRA first.","پنل مدیریت پشتیبانی":"Support admin panel","مرکز پشتیبانی TEXRA":"TEXRA Support Center","مدیریت درخواست‌ها و گزارش‌های کاربران":"Manage user requests and reports","درخواست‌های کاربران":"User requests","درخواست‌های من":"My requests","اطلاعات این کاربر در دسترس نیست.":"User information is unavailable.","خطا در خروج:":"Sign-out error:","با موفقیت از حساب خارج شد.":"Signed out successfully.","لطفاً ایمیل معتبر وارد کن.":"Please enter a valid email.","در حال ارسال لینک ورود...":"Sending login link...","لینک ورود به ایمیلت ارسال شد. ایمیلت رو بررسی کن.":"Login link sent to your email. Check your inbox.","خطا در ارسال ایمیل:":"Email sending error:","مدیریت کاربران و مسدودسازی":"Manage users and blocking","مدیریت گفتگوها":"Manage conversations","مدیریت گزارش‌ها":"Manage reports","تأیید کانال‌ها":"Verify channels","تنظیمات و قابلیت‌های TEXRA":"TEXRA settings and features","ارتباط با سرویس مدیریت برقرار نشد.":"Couldn't connect to management service.","متصل و پاسخ‌گو":"Connected and responsive","نامشخص":"Unknown","شناسه:":"ID:","مالک اصلی":"Primary owner","مسدود تا":"Blocked until","فعال":"Active","حساب مالک":"Owner account","رفع مسدودی":"Unblock","مسدودسازی":"Block","دلیل مسدودسازی این حساب را وارد کن:":"Enter a reason for blocking this account:","مسدودی این حساب برداشته شود؟":"Unblock this account?","مسدودی حساب برداشته شد.":"Account unblocked.","کاربری با این مشخصات پیدا نشد.":"No user found with these details.","هنوز حسابی ثبت نشده است.":"No accounts have been registered yet.","دارای تیک آبی":"Verified","بدون تیک آبی":"Not verified","تیک ثابت مالک":"Permanent owner badge","برداشتن تیک آبی":"Remove verification","فعال‌کردن تیک آبی":"Enable verification","تیک آبی برای این حساب فعال شود؟":"Enable verification for this account?","تیک آبی این حساب برداشته شود؟":"Remove verification from this account?","تیک آبی حساب فعال شد.":"Account verified.","تیک آبی حساب برداشته شد.":"Account verification removed.","هنوز گفتگویی ثبت نشده است.":"No conversations have been registered yet.","قفل مدیریتی فعال":"Admin lock active","وضعیت عادی":"Normal status","بازکردن گفتگو":"Unlock conversation","قفل گفتگو":"Lock conversation","دلیل قفل‌کردن گفتگو:":"Reason for locking conversation:","ارسال پیام در این گفتگو دوباره فعال شود؟":"Enable messaging in this conversation again?","گفتگو قفل شد.":"Conversation locked.","قفل گفتگو برداشته شد.":"Conversation unlocked.","اطلاعات کانال":"Channel information","اطلاعات گروه":"Group information","مشاهدهٔ مشخصات هدف گزارش‌شده":"View reported target details","تصویر":"Image","بدون عنوان":"Untitled","عمومی":"Public","خصوصی":"Private","شناسه عمومی":"Public ID","شناسه گفتگو":"Conversation ID","تاریخ ایجاد":"Created at","گزارشی با این وضعیت ثبت نشده است.":"No reports with this status.","گروه / کانال / گفتگو":"Group / channel / conversation","تغییر وضعیت گزارش":"Change report status"});
 Object.assign(dictionaries.ar,{"مخاطبین":"جهات الاتصال","پروفایل":"الملف الشخصي","● آنلاین":"● متصل","رفع مسدود کاربر":"إلغاء حظر المستخدم","با فعال کردن این دکمه، مخاطب فقط یک‌بار می‌تواند به ویس گوش بدهد.":"عند تفعيل هذا الخيار، يمكن للمستلم الاستماع إلى الرسالة الصوتية مرة واحدة فقط.","برای لغو کردن، نوار را بکشید":"اسحب الشريط للإلغاء","ایموجی":"رموز تعبيرية","استیکر":"ملصقات","پک‌های استیکر من":"حزم الملصقات الخاصة بي","پک‌ها روی همین دستگاه ذخیره می‌شوند":"تُحفظ الحزم على هذا الجهاز","＋ پک جدید":"＋ حزمة جديدة","＋ استیکر":"＋ ملصق","در حال بارگذاری پک‌ها…":"جارٍ تحميل حزم الملصقات…","GIFهای متحرک":"صور GIF متحركة","فایل GIF یا ویدیوی کوتاهت را انتخاب کن تا در گفتگو ارسال شود.":"اختر ملف GIF أو مقطع فيديو قصير لإرساله في المحادثة.","انتخاب GIF از گوشی":"اختيار GIF من الهاتف","بی‌صدا کردن":"كتم","پنل مالک":"لوحة المالك","مدیریت مرکزی و نظارت بر سامانه":"الإدارة المركزية ومراقبة النظام","در حال آماده‌سازی پنل مدیریت...":"جارٍ إعداد لوحة الإدارة...","نمای کلی":"نظرة عامة","کاربران":"المستخدمون","گزارش‌ها":"البلاغات","تیک آبی کانال‌ها":"توثيق القنوات","تیک آبی کاربران":"توثيق المستخدمين","بازدیدکنندگان پروفایل":"زوار الملف الشخصي","وضعیت کلی برنامه":"حالة التطبيق","↻ تازه‌سازی":"↻ تحديث","حساب‌های ثبت‌شده":"الحسابات المسجلة","پیام‌ها":"الرسائل","گزارش‌های باز":"البلاغات المفتوحة","حساب‌های مسدود":"الحسابات المحظورة","اتصال پایگاه داده":"اتصال قاعدة البيانات","در حال بررسی...":"جارٍ التحقق...","آخرین فعالیت‌های مدیریتی":"آخر الأنشطة الإدارية","در حال دریافت...":"جارٍ التحميل...","در حال دریافت کاربران...":"جارٍ تحميل المستخدمين...","در حال دریافت گفتگوها...":"جارٍ تحميل المحادثات...","وضعیت گزارش‌ها":"حالة البلاغات","همه گزارش‌ها":"كل البلاغات","باز":"مفتوح","در حال بررسی":"قيد المراجعة","رسیدگی‌شده":"تمت المعالجة","ردشده":"مرفوض","در حال دریافت گزارش‌ها...":"جارٍ تحميل البلاغات...","فهرست حساب‌هایی که پروفایل مالک را مشاهده کرده‌اند. فقط بازدیدکنندگان واردشده ثبت می‌شوند.":"الحسابات التي شاهدت الملف الشخصي للمالك. يتم تسجيل الزوار الذين سجلوا الدخول فقط.","برای دریافت فهرست، تازه‌سازی را بزن.":"اضغط على تحديث لتحميل القائمة.","این گزینه‌ها در سطح سرور ذخیره می‌شوند و تغییرشان روی تمام کاربران اثر دارد.":"تُحفظ هذه الإعدادات على الخادم وتؤثر في جميع المستخدمين.","در حال دریافت تنظیمات...":"جارٍ تحميل الإعدادات...","گزارش":"إبلاغ","این کاربر چه مشکلی دارد؟":"ما المشكلة المتعلقة بهذا المستخدم؟","به این کاربر علاقه ندارم":"لا أرغب في رؤية هذا المستخدم","کودک‌آزاری":"إساءة معاملة الأطفال","خشونت":"عنف","کالاها و خدمات غیر مجاز":"سلع وخدمات محظورة","محتوای بزرگسالان غیر مجاز":"محتوى للبالغين محظور","داده‌های شخصی":"بيانات شخصية","کلاهبرداری یا تقلب":"احتيال أو خداع","حق تکثیر":"حقوق النشر","هرزنامه":"رسائل مزعجة","دیگر":"أخرى","مسدود کردن کاربر":"حظر المستخدم","حذف گفتگو برای خودم":"حذف المحادثة لدي","حذف گفتگو برای هر دو نفر":"حذف المحادثة للطرفين","گزارش گروه / کانال":"الإبلاغ عن مجموعة / قناة","ساخت نظرسنجی":"إنشاء استطلاع","مدیریت گروه / کانال":"إدارة المجموعة / القناة","ظاهر فضای گفتگوی خودت رو انتخاب کن.":"اختر مظهر المحادثة.","کره زمین آبی TEXRA":"كوكب TEXRA الأزرق","فضای ستاره‌ای":"فضاء النجوم","تیره ساده":"داكن بسيط","عملیات پیام":"إجراءات الرسالة","حذف":"حذف","کپی":"نسخ","فوروارد":"إعادة توجيه","پاسخ":"رد","ویرایش":"تعديل","سنجاق":"تثبيت","ذخیره":"حفظ","واکنش":"تفاعل","تأیید عملیات":"تأكيد الإجراء","برای هر دو نفر":"للطرفين","انصراف":"إلغاء","تأیید":"تأكيد","بخش‌های بیشتر":"المزيد من الأقسام","فضای شخصی TEXRA":"مساحة TEXRA الشخصية","نام کانال":"اسم القناة","مدیریت کانال":"إدارة القناة","اشتراک‌گذاری":"مشاركة","مشترکین":"المشتركون","مدیران":"المشرفون","تنظیمات کانال":"إعدادات القناة","به اشتراک‌گذاری":"مشاركة","ترک کانال":"مغادرة القناة","توضیحات کانال":"وصف القناة","لینک دعوت":"رابط الدعوة","رسانه‌ها":"الوسائط","لینک‌ها":"الروابط","موزیک‌ها":"الموسيقى","صداها":"الصوتيات","گیف‌ها":"صور GIF","هنوز محتوایی منتشر نشده است.":"لم يتم نشر أي محتوى بعد.","حساب‌های ذخیره‌شده روی این دستگاه":"الحسابات المحفوظة على هذا الجهاز","افزودن مخاطب":"إضافة جهة اتصال","نام مخاطب را بررسی کن؛ می‌توانی همین‌جا آن را تغییر بدهی.":"تحقق من اسم جهة الاتصال؛ يمكنك تغييره هنا.","نام":"الاسم","نام خانوادگی":"اسم العائلة","ذخیره مخاطب":"حفظ جهة الاتصال","اطلاعات پروفایل":"معلومات الملف الشخصي","حذف کاربر":"حذف المستخدم","برای دیدن کامل عکس روی عکس کلیک کن":"اضغط على الصورة لعرضها كاملة","مالک تکسرا":"مالك TEXRA","● وضعیت در دسترس نیست":"● الحالة غير متاحة","افزودن به مخاطبین":"إضافة إلى جهات الاتصال","تماس":"اتصال","تنظیم عکس":"تعيين الصورة","ویرایش اطلاعات":"تعديل المعلومات","کانال":"قناة","هنوز کانالی به این پروفایل متصل نشده است.":"لم يتم ربط قناة بهذا الملف الشخصي بعد.","شماره تلفن":"رقم الهاتف","نمایش داده نمی‌شود":"غير معروض","تاریخ تولد":"تاريخ الميلاد","بیوگرافی":"نبذة","بیو ندارد":"لا توجد نبذة","نام کاربری":"اسم المستخدم","پست‌ها":"المنشورات","فایل‌ها":"الملفات","GIFها":"صور GIF","رسانه‌ای برای نمایش وجود ندارد.":"لا توجد وسائط لعرضها.","گروه‌های مشترک":"المجموعات المشتركة","تنظیمات نوتیفیکیشن":"إعدادات الإشعارات","موسیقی پروفایل":"موسيقى الملف الشخصي","هنوز موسیقی‌ای برای این پروفایل انتخاب نشده است.":"لم يتم اختيار موسيقى لهذا الملف الشخصي بعد.","ویرایش پروفایل من":"تعديل ملفي الشخصي","نام نمایشی":"اسم العرض","کانال متصل به پروفایل":"القناة المرتبطة بالملف الشخصي","هنوز کانالی انتخاب نشده است":"لم يتم اختيار قناة بعد","＋ افزودن کانال":"＋ إضافة قناة","حذف اتصال":"إزالة الربط","درباره من":"نبذة عني","تصویر پروفایل":"صورة الملف الشخصي","پس‌زمینه قاب عکس":"خلفية الصورة","موسیقی پروفایل از گوشی":"موسيقى الملف الشخصي من الهاتف","ذخیره تغییرات":"حفظ التغييرات","‹ بازگشت":"‹ رجوع","انتخاب کانال من":"اختيار قناتي","فقط کانال‌هایی نمایش داده می‌شوند که خودت ساخته‌ای.":"تظهر فقط القنوات التي أنشأتها.","عکس پروفایل":"صورة الملف الشخصي","موسیقی پروفایل TEXRA":"موسيقى ملف TEXRA الشخصي","افزودن به پروفایل":"إضافة إلى الملف الشخصي","این دستگاه":"هذا الجهاز","نشست فعلی حساب":"جلسة الحساب الحالية","همین حالا فعال":"نشط الآن","فعلی":"الحالي","نشست‌های دیگر":"جلسات أخرى","خروج از سایر دستگاه‌ها":"تسجيل الخروج من الأجهزة الأخرى","ذخیره تنظیمات":"حفظ الإعدادات","هیچ‌کس":"لا أحد","ارسال و نمایش رسید خواندن":"إرسال وعرض إشعارات القراءة","وضعیت تایپ کردن":"حالة الكتابة","نمایش وضعیت تایپ من":"عرض حالة الكتابة لدي","کاربران مسدودشده":"المستخدمون المحظورون","افرادی که مسدود کرده‌ای و می‌توانی رفع مسدودی کنی.":"الأشخاص الذين حظرتهم ويمكنك إلغاء حظرهم هنا.","در حال بارگذاری…":"جارٍ التحميل…","پیام صوتی":"رسالة صوتية","پخش پیام صوتی":"تشغيل الرسالة الصوتية","این ویس حذف شده است":"تم حذف هذه الرسالة الصوتية","این ویس قبلاً پخش شده و حذف شده است.":"تم تشغيل هذه الرسالة الصوتية وحذفها بالفعل.","زمان پخش این ویس تمام شده است.":"انتهت صلاحية هذه الرسالة الصوتية.","این ویس در دسترس نیست.":"هذه الرسالة الصوتية غير متاحة.","این ویس فقط یک بار پخش می‌شود":"يمكن تشغيل هذه الرسالة الصوتية مرة واحدة فقط","توقف پخش":"إيقاف التشغيل","پخش ویس ممکن نشد.":"تعذر تشغيل الرسالة الصوتية.","بازدید":"المشاهدات","خوانده‌شده":"مقروء","ارسال‌شده":"تم الإرسال","ویرایش‌شده":"تم التعديل","📌 سنجاق‌شده":"📌 مثبّت","در حال ارسال فایل":"جارٍ إرسال الملف","در حال ثبت پیام...":"جارٍ إرسال الرسالة...","در حال بارگذاری":"جارٍ التحميل","لغو بارگذاری":"إلغاء التحميل","پیام شما:":"رسالتك:","پیام:":"رسالة:","متن پیام کپی شد.":"تم نسخ نص الرسالة.","کپی خودکار در این مرورگر در دسترس نیست.":"النسخ التلقائي غير متاح في هذا المتصفح.","ایموجی واکنش را وارد کن:":"أدخل رمز التفاعل:","پیام ذخیره‌شده":"رسالة محفوظة","پیام به گفتگوی پیام‌های ذخیره‌شده اضافه شد.":"تمت إضافة الرسالة إلى الرسائل المحفوظة.","متن جدید پیام را وارد کن:":"أدخل نص الرسالة الجديد:","حذف پیام":"حذف الرسالة","حذف برای هر دو نفر":"حذف للطرفين","سنجاق پیام":"تثبيت الرسالة","این پیام سنجاق شود؟":"هل تريد تثبيت هذه الرسالة؟","هنوز پیامی ارسال نشده":"لم يتم إرسال أي رسائل بعد","پیام‌های ذخیره‌شده":"الرسائل المحفوظة","گفتگوی جدید":"محادثة جديدة","گفتگوی خصوصی":"محادثة خاصة","اتصال برقرار نشد؛ دوباره تلاش کن.":"تعذر الاتصال؛ حاول مرة أخرى.","این گروه یا کانال چه مشکلی دارد؟":"ما المشكلة المتعلقة بهذه المجموعة أو القناة؟","اول یک گفتگو را باز کن.":"افتح محادثة أولاً.","مدیریت اعضا و تنظیمات فقط برای گروه‌ها و کانال‌هاست.":"إدارة الأعضاء والإعدادات متاحة للمجموعات والقنوات فقط.","فقط مالک یا مدیر می‌تواند این بخش را مدیریت کند.":"يمكن للمالك أو المشرف فقط إدارة هذا القسم.","تغییر نام":"تغيير الاسم","ویرایش توضیحات":"تعديل الوصف","تغییر عمومی/خصوصی":"تغيير عام / خاص","افزودن عضو با شناسه":"إضافة عضو باسم المستخدم","تعیین مدیر":"تعيين مشرف","حذف عضو با شناسه":"إزالة عضو باسم المستخدم","ساخت موضوع":"إنشاء موضوع","ساخت لینک دعوت":"إنشاء رابط دعوة","مدیریت":"إدارة","نام جدید:":"الاسم الجديد:","توضیحات:":"الوصف:","کانال عمومی باشد؟":"هل تريد أن تكون القناة عامة؟","شناسه کاربر را وارد کن (بدون @):":"أدخل اسم المستخدم (بدون @):","عنوان موضوع:":"عنوان الموضوع:","تغییرات ذخیره شد.":"تم حفظ التغييرات.","سؤال نظرسنجی را وارد کن:":"أدخل سؤال الاستطلاع:","گزینه‌ها را با ویرگول جدا کن (حداقل ۲ گزینه):":"افصل الخيارات بفواصل (خياران على الأقل):","این کاربر در حساب TEXRA مسدود شود؟":"هل تريد حظر هذا المستخدم على TEXRA؟","کاربر در حساب TEXRA مسدود شد.":"تم حظر المستخدم على TEXRA.","گفتگو برای هر دو طرف حذف شد.":"تم حذف المحادثة للطرفين.","گفتگو از حساب شما حذف شد.":"تم حذف المحادثة من حسابك.","فعال‌کردن اعلان‌ها":"تفعيل الإشعارات","اخطار مدیریت TEXRA":"تنبيه إدارة TEXRA","با موفقیت به گفتگو پیوستی. ✨":"انضممت إلى المحادثة بنجاح. ✨","حساب تأییدشده":"حساب موثّق","مالک تأییدشده TEXRA":"مالك TEXRA موثّق","کاربر پیدا نشد":"لم يتم العثور على المستخدم","بیوگرافی من":"نبذتي","حساب پشتیبانی رسمی":"حساب الدعم الرسمي","پشتیبانی رسمی TEXRA":"دعم TEXRA الرسمي","پخش":"تشغيل","حجم تصویر باید حداکثر 5 مگابایت باشد.":"يجب ألا يتجاوز حجم الصورة 5 ميغابايت.","حجم موسیقی باید حداکثر 15 مگابایت باشد.":"يجب ألا يتجاوز حجم الموسيقى 15 ميغابايت.","در حال ذخیره...":"جارٍ الحفظ...","نام نمایشی باید حداقل ۲ حرف باشد.":"يجب أن يتكون اسم العرض من حرفين على الأقل.","لطفاً یک فایل صوتی معتبر انتخاب کن.":"يرجى اختيار ملف صوتي صالح.","پروفایل با موفقیت ذخیره شد.":"تم حفظ الملف الشخصي بنجاح.","هنوز توضیحی نوشته نشده است.":"لم تتم إضافة وصف بعد.","تغییر کانال":"تغيير القناة","جدید":"جديد","پاسخ داده‌شده":"تم الرد","بسته‌شده":"مغلق","حساب کاربری":"الحساب","گزارش خطا":"الإبلاغ عن خطأ","امنیت":"الأمان","پیشنهاد":"اقتراح","سایر":"أخرى","ارتباط با مرکز پشتیبانی برقرار نشد.":"تعذر الاتصال بمركز الدعم.","فیلتر وضعیت":"تصفية الحالة","تازه‌سازی":"تحديث","بازگشت":"رجوع","وضعیت گزارش":"حالة البلاغ","هنوز درخواستی ثبت نکرده‌ای.":"لم ترسل أي طلب بعد.","درخواست":"طلب","درخواست پشتیبانی":"طلب دعم","در حال دریافت درخواست‌ها...":"جارٍ تحميل الطلبات...","فهرست درخواست‌های کاربران به‌روز شد.":"تم تحديث قائمة طلبات المستخدمين.","درخواست‌های تو به‌روز شد.":"تم تحديث طلباتك.","در حال باز کردن درخواست...":"جارٍ فتح الطلب...","پشتیبانی":"الدعم","شما":"أنت","درخواست باز شد.":"تم فتح الطلب.","در حال ارسال...":"جارٍ الإرسال...","ارسال درخواست":"إرسال الطلب","وضعیت درخواست تغییر کرد.":"تم تغيير حالة الطلب.","گزارش بدون عنوان":"بلاغ بلا عنوان","گروه یا کانال":"مجموعة أو قناة","گزارش‌دهنده:":"مقدّم البلاغ:","شناسه مورد گزارش‌شده:":"معرّف العنصر المُبلّغ عنه:","ثبت وضعیت":"حفظ الحالة","گزارش‌ها به‌روز شدند.":"تم تحديث البلاغات.","ابتدا وارد حساب TEXRA شو.":"سجّل الدخول إلى TEXRA أولاً.","پنل مدیریت پشتیبانی":"لوحة إدارة الدعم","مرکز پشتیبانی TEXRA":"مركز دعم TEXRA","مدیریت درخواست‌ها و گزارش‌های کاربران":"إدارة طلبات المستخدمين وبلاغاتهم","درخواست‌های کاربران":"طلبات المستخدمين","درخواست‌های من":"طلباتي","اطلاعات این کاربر در دسترس نیست.":"معلومات هذا المستخدم غير متاحة.","خطا در خروج:":"خطأ في تسجيل الخروج:","با موفقیت از حساب خارج شد.":"تم تسجيل الخروج بنجاح.","لطفاً ایمیل معتبر وارد کن.":"يرجى إدخال بريد إلكتروني صالح.","در حال ارسال لینک ورود...":"جارٍ إرسال رابط تسجيل الدخول...","لینک ورود به ایمیلت ارسال شد. ایمیلت رو بررسی کن.":"تم إرسال رابط تسجيل الدخول إلى بريدك. تحقق من صندوق الوارد.","خطا در ارسال ایمیل:":"خطأ في إرسال البريد الإلكتروني:","مدیریت کاربران و مسدودسازی":"إدارة المستخدمين والحظر","مدیریت گفتگوها":"إدارة المحادثات","مدیریت گزارش‌ها":"إدارة البلاغات","تأیید کانال‌ها":"توثيق القنوات","تنظیمات و قابلیت‌های TEXRA":"إعدادات وميزات TEXRA","ارتباط با سرویس مدیریت برقرار نشد.":"تعذر الاتصال بخدمة الإدارة.","متصل و پاسخ‌گو":"متصل ويستجيب","نامشخص":"غير معروف","شناسه:":"المعرّف:","مالک اصلی":"المالك الرئيسي","مسدود تا":"محظور حتى","فعال":"نشط","حساب مالک":"حساب المالك","رفع مسدودی":"إلغاء الحظر","مسدودسازی":"حظر","دلیل مسدودسازی این حساب را وارد کن:":"أدخل سبب حظر هذا الحساب:","مسدودی این حساب برداشته شود؟":"هل تريد إلغاء حظر هذا الحساب؟","مسدودی حساب برداشته شد.":"تم إلغاء حظر الحساب.","کاربری با این مشخصات پیدا نشد.":"لم يتم العثور على مستخدم بهذه البيانات.","هنوز حسابی ثبت نشده است.":"لم يتم تسجيل أي حساب بعد.","دارای تیک آبی":"موثّق","بدون تیک آبی":"غير موثّق","تیک ثابت مالک":"شارة المالك الدائمة","برداشتن تیک آبی":"إزالة التوثيق","فعال‌کردن تیک آبی":"تفعيل التوثيق","تیک آبی برای این حساب فعال شود؟":"هل تريد توثيق هذا الحساب؟","تیک آبی این حساب برداشته شود؟":"هل تريد إزالة التوثيق من هذا الحساب؟","تیک آبی حساب فعال شد.":"تم توثيق الحساب.","تیک آبی حساب برداشته شد.":"تمت إزالة توثيق الحساب.","هنوز گفتگویی ثبت نشده است.":"لم يتم تسجيل أي محادثات بعد.","قفل مدیریتی فعال":"قفل إداري مفعّل","وضعیت عادی":"الحالة طبيعية","بازکردن گفتگو":"إلغاء قفل المحادثة","قفل گفتگو":"قفل المحادثة","دلیل قفل‌کردن گفتگو:":"سبب قفل المحادثة:","ارسال پیام در این گفتگو دوباره فعال شود؟":"هل تريد إعادة تفعيل إرسال الرسائل في هذه المحادثة؟","گفتگو قفل شد.":"تم قفل المحادثة.","قفل گفتگو برداشته شد.":"تم إلغاء قفل المحادثة.","اطلاعات کانال":"معلومات القناة","اطلاعات گروه":"معلومات المجموعة","مشاهدهٔ مشخصات هدف گزارش‌شده":"عرض تفاصيل العنصر المُبلّغ عنه","تصویر":"صورة","بدون عنوان":"بلا عنوان","عمومی":"عام","خصوصی":"خاص","شناسه عمومی":"المعرّف العام","شناسه گفتگو":"معرّف المحادثة","تاریخ ایجاد":"تاريخ الإنشاء","گزارشی با این وضعیت ثبت نشده است.":"لا توجد بلاغات بهذه الحالة.","گروه / کانال / گفتگو":"مجموعة / قناة / محادثة","تغییر وضعیت گزارش":"تغيير حالة البلاغ"});


 Object.assign(dictionaries.en,{"مخاطبین ذخیره‌شده":"Saved contacts","هنوز پستی منتشر نشده است.":"No posts have been published yet.","رسانه‌ای برای نمایش وجود ندارد.":"No media to display.","نشست ورود فعلی حساب و کنترل نشست‌های دیگر.":"Current account session and control of other sessions.","با این کار از حساب در دستگاه‌ها و مرورگرهای دیگر خارج می‌شوی؛ نشست فعلی باقی می‌ماند.":"This will sign you out of other devices and browsers; your current session will remain active.","فهرست کامل دستگاه‌ها در API فعلی Supabase در دسترس نیست؛ بنابراین دستگاه‌های دیگر به‌صورت جداگانه نمایش داده نمی‌شوند.":"The current Supabase API does not provide a complete device list, so other devices cannot be shown individually.","کنترل کن چه اطلاعاتی از وضعیت حضورت دیده شود.":"Control what information about your presence is visible.","ثبت بازدید پروفایل مالک TEXRA":"TEXRA owner profile view tracking","هنگام مشاهده پروفایل مالک، نام اکانت و زمان بازدید برای مالک ثبت می‌شود. فقط کاربران واردشده ثبت می‌شوند و ایمیل یا شناسه کاربری در فهرست نمایش داده نمی‌شود.":"When the owner's profile is viewed, the account name and visit time are recorded for the owner. Only signed-in users are recorded; email addresses and user IDs are not shown in the list.","آخرین بازدید و وضعیت آنلاین":"Last seen and online status","چه کسانی بتوانند زمان حضور و آنلاین بودنت را ببینند؟":"Who can see your last seen and online status?","با انتخاب «هیچ‌کس»، وضعیت آنلاین و آخرین بازدیدت در نسخه به‌روز TEXRA برای دیگران نمایش داده نمی‌شود.":"If you choose “Nobody”, your online status and last seen will be hidden from others in the latest version of TEXRA.","تیک خوانده‌شدن پیام‌ها":"Message read receipts","اگر خاموشش کنی، دیگران متوجه خواندن پیام‌هایشان نمی‌شوند؛ تو هم تیک خوانده‌شدن پیام‌هایت را نمی‌بینی.":"If disabled, others won't know when you read their messages, and you won't see read receipts either.","اگر خاموشش کنی، هنگام نوشتن پیام به دیگران نمایش داده نمی‌شود که در حال تایپ هستی.":"If disabled, others won't see when you're typing.","ذخیره تنظیمات":"Save settings","در حال بارگذاری مخاطبین...":"Loading contacts...","دریافت مخاطبین ناموفق بود:":"Failed to load contacts:","دریافت اطلاعات مخاطبین ناموفق بود:":"Failed to load contact information:"});
 Object.assign(dictionaries.ar,{"مخاطبین ذخیره‌شده":"جهات الاتصال المحفوظة","هنوز پستی منتشر نشده است.":"لم يتم نشر أي منشورات بعد.","رسانه‌ای برای نمایش وجود ندارد.":"لا توجد وسائط لعرضها.","نشست ورود فعلی حساب و کنترل نشست‌های دیگر.":"جلسة الحساب الحالية والتحكم في الجلسات الأخرى.","با این کار از حساب در دستگاه‌ها و مرورگرهای دیگر خارج می‌شوی؛ نشست فعلی باقی می‌ماند.":"سيؤدي ذلك إلى تسجيل خروجك من الأجهزة والمتصفحات الأخرى، مع إبقاء جلستك الحالية نشطة.","فهرست کامل دستگاه‌ها در API فعلی Supabase در دسترس نیست؛ بنابراین دستگاه‌های دیگر به‌صورت جداگانه نمایش داده نمی‌شوند.":"لا توفر واجهة Supabase الحالية قائمة كاملة بالأجهزة، لذلك لا يمكن عرض الأجهزة الأخرى بشكل منفصل.","کنترل کن چه اطلاعاتی از وضعیت حضورت دیده شود.":"تحكم في المعلومات التي يمكن للآخرين رؤيتها عن حالة حضورك.","ثبت بازدید پروفایل مالک TEXRA":"تسجيل زيارات الملف الشخصي لمالك TEXRA","هنگام مشاهده پروفایل مالک، نام اکانت و زمان بازدید برای مالک ثبت می‌شود. فقط کاربران واردشده ثبت می‌شوند و ایمیل یا شناسه کاربری در فهرست نمایش داده نمی‌شود.":"عند مشاهدة الملف الشخصي للمالك، يتم تسجيل اسم الحساب ووقت الزيارة للمالك. يتم تسجيل المستخدمين الذين سجلوا الدخول فقط، ولا يظهر البريد الإلكتروني أو معرّف المستخدم في القائمة.","آخرین بازدید و وضعیت آنلاین":"آخر ظهور وحالة الاتصال","چه کسانی بتوانند زمان حضور و آنلاین بودنت را ببینند؟":"من يمكنه رؤية وقت آخر ظهورك وحالة اتصالك؟","با انتخاب «هیچ‌کس»، وضعیت آنلاین و آخرین بازدیدت در نسخه به‌روز TEXRA برای دیگران نمایش داده نمی‌شود.":"عند اختيار «لا أحد»، لن تظهر حالة اتصالك وآخر ظهورك للآخرين في أحدث إصدار من TEXRA.","تیک خوانده‌شدن پیام‌ها":"إيصالات قراءة الرسائل","اگر خاموشش کنی، دیگران متوجه خواندن پیام‌هایشان نمی‌شوند؛ تو هم تیک خوانده‌شدن پیام‌هایت را نمی‌بینی.":"عند إيقافه، لن يعرف الآخرون أنك قرأت رسائلهم، ولن ترى إيصالات قراءة رسائلك أيضًا.","اگر خاموشش کنی، هنگام نوشتن پیام به دیگران نمایش داده نمی‌شود که در حال تایپ هستی.":"عند إيقافه، لن يرى الآخرون أنك تكتب رسالة.","ذخیره تنظیمات":"حفظ الإعدادات","در حال بارگذاری مخاطبین...":"جارٍ تحميل جهات الاتصال...","دریافت مخاطبین ناموفق بود:":"فشل تحميل جهات الاتصال:","دریافت اطلاعات مخاطبین ناموفق بود:":"فشل تحميل معلومات جهات الاتصال:"});
 Object.assign(dictionaries.en,{
 "کاربر TEXRA":"TEXRA user","انتخاب تم":"Choose theme","افزودن استوری":"Add story","شروع گفتگوی جدید":"Start a new chat","ناوبری اصلی":"Main navigation","لغو پاسخ":"Cancel reply","ضمیمه":"Attachment","ایموجی، استیکر و GIF":"Emoji, stickers & GIFs","یک‌بار گوش‌دادن":"Listen once","توقف موقت":"Pause","ارسال ضبط":"Send recording","پنل ایموجی، استیکر و GIF":"Emoji, stickers & GIF panel","نوع رسانه":"Media type","جست‌وجوی ایموجی...":"Search emoji...","جست‌وجوی ایموجی":"Search emoji","دسته‌بندی ایموجی":"Emoji categories","اخیر":"Recent","صورتک‌ها":"Smileys","آدم‌ها":"People","طبیعت":"Nature","غذا":"Food","فعالیت‌ها":"Activities","سفر":"Travel","اشیا":"Objects","نمادها":"Symbols","پک جدید":"New pack","پک‌های استیکر":"Sticker packs","GIFهای متحرک":"Animated GIFs","مشاهده اطلاعات کانال":"View channel info","بستن پنل":"Close panel","جستجو با نام، ایمیل یا شناسه...":"Search by name, email or ID...","جستجو با نام، آیدی، ایمیل یا شناسه کاربر...":"Search by name, username, email or user ID...","جستجو با نام، آیدی یا شناسه کانال...":"Search by name, username or channel ID...","در حال دریافت کانال‌ها...":"Loading channels...","گزارش کاربر":"Report user","پروفایل کانال":"Channel profile","ویرایش کانال":"Edit channel","کپی لینک":"Copy link","نمایش رسانه":"View media","نام خانوادگی (اختیاری)":"Last name (optional)","پروفایل TEXRA":"TEXRA profile","نمایش کامل عکس پروفایل":"View full profile photo","تأییدشده":"Verified","وضعیت در دسترس نیست":"Status unavailable","کپی شناسه":"Copy ID","محتوای گفتگو":"Chat content","نامی که دیگران می‌بینند":"Name visible to others","افزودن کانال":"Add channel","چند خط درباره خودت...":"A few lines about yourself...","عکس کامل پروفایل":"Full profile photo","پخش موسیقی پروفایل":"Play profile music","هیچ گفتگویی وجود ندارد":"No conversations yet","هنوز گفتگویی نداری":"You don't have any chats yet"
 });
 Object.assign(dictionaries.ar,{
 "کاربر TEXRA":"مستخدم TEXRA","انتخاب تم":"اختيار السمة","افزودن استوری":"إضافة حالة","شروع گفتگوی جدید":"بدء محادثة جديدة","ناوبری اصلی":"التنقل الرئيسي","لغو پاسخ":"إلغاء الرد","ضمیمه":"مرفق","ایموجی، استیکر و GIF":"الرموز التعبيرية والملصقات وGIF","یک‌بار گوش‌دادن":"استماع مرة واحدة","توقف موقت":"إيقاف مؤقت","ارسال ضبط":"إرسال التسجيل","پنل ایموجی، استیکر و GIF":"لوحة الرموز والملصقات وGIF","نوع رسانه":"نوع الوسائط","جست‌وجوی ایموجی...":"البحث عن رمز تعبيري...","جست‌وجوی ایموجی":"البحث عن رمز تعبيري","دسته‌بندی ایموجی":"فئات الرموز التعبيرية","اخیر":"الأخيرة","صورتک‌ها":"الوجوه","آدم‌ها":"الأشخاص","طبیعت":"الطبيعة","غذا":"الطعام","فعالیت‌ها":"الأنشطة","سفر":"السفر","اشیا":"الأشياء","نمادها":"الرموز","پک جدید":"حزمة جديدة","پک‌های استیکر":"حزم الملصقات","GIFهای متحرک":"صور GIF متحركة","مشاهده اطلاعات کانال":"عرض معلومات القناة","بستن پنل":"إغلاق اللوحة","جستجو با نام، ایمیل یا شناسه...":"البحث بالاسم أو البريد أو المعرّف...","جستجو با نام، آیدی، ایمیل یا شناسه کاربر...":"البحث بالاسم أو اسم المستخدم أو البريد أو معرّف المستخدم...","جستجو با نام، آیدی یا شناسه کانال...":"البحث باسم القناة أو اسم المستخدم أو معرّفها...","در حال دریافت کانال‌ها...":"جارٍ تحميل القنوات...","گزارش کاربر":"الإبلاغ عن مستخدم","پروفایل کانال":"ملف القناة","ویرایش کانال":"تعديل القناة","کپی لینک":"نسخ الرابط","نمایش رسانه":"عرض الوسائط","نام خانوادگی (اختیاری)":"اسم العائلة (اختياري)","پروفایل TEXRA":"ملف TEXRA الشخصي","نمایش کامل عکس پروفایل":"عرض صورة الملف الشخصي كاملة","تأییدشده":"موثّق","وضعیت در دسترس نیست":"الحالة غير متاحة","کپی شناسه":"نسخ المعرّف","محتوای گفتگو":"محتوى المحادثة","نامی که دیگران می‌بینند":"الاسم الذي يراه الآخرون","افزودن کانال":"إضافة قناة","چند خط درباره خودت...":"اكتب نبذة قصيرة عنك...","عکس کامل پروفایل":"صورة الملف الشخصي كاملة","پخش موسیقی پروفایل":"تشغيل موسيقى الملف الشخصي","هیچ گفتگویی وجود ندارد":"لا توجد محادثات بعد","هنوز گفتگویی نداری":"ليس لديك محادثات بعد"
 });
 Object.assign(dictionaries.en,{
 "هیچ کاربری را مسدود نکرده‌ای.":"You haven't blocked anyone.",
 "هیچ کاربری را مسدود نکرده‌ای":"You haven't blocked anyone",
 "نشست فعلی این حساب در این مرورگر":"This account's current session in this browser",
 "فهرست کامل دستگاه‌ها در API فعلی Supabase در دسترس نیست؛ بنابراین دستگاه‌های دیگر به‌صورت جداگانه نمایش داده نمی‌شوند.":"The current Supabase API does not provide a complete device list, so other devices cannot be shown individually.",
 "پیام":"Message",
 "سکوت":"Mute",
 "لغو سکوت":"Unmute",
 "اعلان‌های این کاربر بی‌صدا شد":"Notifications from this user are muted",
 "سکوت این کاربر لغو شد":"This user is no longer muted"
 });
 Object.assign(dictionaries.ar,{
 "هیچ کاربری را مسدود نکرده‌ای.":"لم تقم بحظر أي مستخدم.",
 "هیچ کاربری را مسدود نکرده‌ای":"لم تقم بحظر أي مستخدم",
 "نشست فعلی این حساب در این مرورگر":"الجلسة الحالية لهذا الحساب في هذا المتصفح",
 "فهرست کامل دستگاه‌ها در API فعلی Supabase در دسترس نیست؛ بنابراین دستگاه‌های دیگر به‌صورت جداگانه نمایش داده نمی‌شوند.":"لا تتيح واجهة Supabase الحالية قائمة كاملة بالأجهزة، لذلك لا يمكن عرض الأجهزة الأخرى بشكل منفصل.",
 "پیام":"رسالة",
 "سکوت":"كتم",
 "لغو سکوت":"إلغاء الكتم",
 "اعلان‌های این کاربر بی‌صدا شد":"تم كتم إشعارات هذا المستخدم",
 "سکوت این کاربر لغو شد":"تم إلغاء كتم هذا المستخدم"
 });
 const attrs=['placeholder','title','aria-label'];
 const originalText=new WeakMap(),originalAttrs=new WeakMap();
 let activeLanguage='fa';
 function translateTextNode(node,dict){
  const parent=node.parentElement;
  if(!parent||parent.closest('#messages,[contenteditable="true"],textarea,input,[data-user-content],.message-bubble,.message-content'))return;
  let state=originalText.get(node);
  if(!state){state={original:node.nodeValue,lastApplied:node.nodeValue};originalText.set(node,state);}
  else if(node.nodeValue!==state.lastApplied){state.original=node.nodeValue;}
  const key=state.original.trim();
  const next=dict[key]?state.original.replace(key,dict[key]):state.original;
  if(node.nodeValue!==next){node.nodeValue=next;}
  state.lastApplied=next;
 }
 function translateElementAttributes(el,dict){
  attrs.forEach(attr=>{
   if(!el.hasAttribute(attr))return;
   let state=originalAttrs.get(el);
   if(!state){state={};attrs.forEach(name=>state[name]={original:el.getAttribute(name),lastApplied:el.getAttribute(name)});originalAttrs.set(el,state);}
   const current=el.getAttribute(attr),item=state[attr];
   if(current!==item.lastApplied)item.original=current;
   if(item.original===null)return;
   const next=dict[item.original]||item.original;
   if(current!==next)el.setAttribute(attr,next);
   item.lastApplied=next;
  });
 }
 function translateSubtree(root){
  const dict=dictionaries[activeLanguage]||{};
  if(root.nodeType===3){translateTextNode(root,dict);return;}
  if(root.nodeType!==1&&root!==document)return;
  if(root.nodeType===1){
   if(root.matches?.('[data-user-content],.message-bubble,.message-content'))return;
   translateElementAttributes(root,dict);
  }
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  let node;
  while((node=walker.nextNode()))translateTextNode(node,dict);
  if(root.querySelectorAll)root.querySelectorAll('input,textarea,button,[title],[aria-label]').forEach(el=>translateElementAttributes(el,dict));
 }
 function apply(language){
  const lang=['fa','en','ar'].includes(language)?language:'fa';
  document.documentElement.lang=lang;
  document.documentElement.dir=lang==='en'?'ltr':'rtl';
  activeLanguage=lang;
  translateSubtree(document.body);
  document.querySelectorAll('[data-texra-language]').forEach(b=>b.classList.toggle('active',b.dataset.texraLanguage===lang));
  try{localStorage.setItem('texra-language',lang)}catch(e){}
 }
 const overlay=document.getElementById('texraLanguageOverlay');
 function open(){overlay?.classList.remove('hidden')}
 function close(){overlay?.classList.add('hidden')}
 document.querySelector('[data-setting="language"]')?.addEventListener('click',open);
 document.getElementById('texraLanguageClose')?.addEventListener('click',close);
 overlay?.addEventListener('click',e=>{if(e.target===overlay)close()});
 overlay?.querySelectorAll('[data-texra-language]').forEach(b=>b.addEventListener('click',()=>{apply(b.dataset.texraLanguage);close()}));
 let saved='fa';try{saved=localStorage.getItem('texra-language')||'fa'}catch(e){}
 apply(saved);
 const languageObserver=new MutationObserver(records=>{
  records.forEach(record=>{
   if(record.type==='childList')record.addedNodes.forEach(node=>{if(node.nodeType===1||node.nodeType===3)translateSubtree(node)});
   else if(record.type==='characterData')translateTextNode(record.target,dictionaries[activeLanguage]||{});
   else if(record.type==='attributes'&&record.target.nodeType===1)translateElementAttributes(record.target,dictionaries[activeLanguage]||{});
  });
 });
 languageObserver.observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:attrs});

})();
