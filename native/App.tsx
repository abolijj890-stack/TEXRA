import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Linking, Platform, Pressable, SafeAreaView, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './src/supabase';

type Screen = 'chats' | 'contacts' | 'settings' | 'profile';
const blue = '#24A1DE';

function parseAuthUrl(url: string) {
  const hash = url.split('#')[1] || '';
  const query = url.split('?')[1] || '';
  const params = new URLSearchParams(hash || query);
  return {
    access_token: params.get('access_token'),
    refresh_token: params.get('refresh_token'),
    code: params.get('code'),
    error: params.get('error_description') || params.get('error'),
  };
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [screen, setScreen] = useState<Screen>('chats');
  const [dark, setDark] = useState(false);
  const [profileName, setProfileName] = useState('کاربر TEXRA');

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setLoading(false); });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    const receive = async (url: string | null) => {
      if (!url || !url.startsWith('texra://auth-callback')) return;
      const auth = parseAuthUrl(url);
      if (auth.error) { Alert.alert('ورود انجام نشد', auth.error); return; }
      if (auth.access_token && auth.refresh_token) {
        const { error } = await supabase.auth.setSession({ access_token: auth.access_token, refresh_token: auth.refresh_token });
        if (error) Alert.alert('خطای ورود', error.message);
      } else if (auth.code) {
        const { error } = await supabase.auth.exchangeCodeForSession(auth.code);
        if (error) Alert.alert('خطای ورود', error.message);
      }
    };
    Linking.getInitialURL().then(receive);
    const linkSub = Linking.addEventListener('url', e => receive(e.url));
    return () => { listener.subscription.unsubscribe(); linkSub.remove(); };
  }, []);

  useEffect(() => {
    if (!session?.user) return;
    supabase.from('texra_profiles').select('display_name').eq('user_id', session.user.id).maybeSingle()
      .then(({ data }) => { if (data?.display_name) setProfileName(data.display_name); });
  }, [session?.user?.id]);

  const sendLogin = async () => {
    const clean = email.trim();
    if (!clean.includes('@')) { Alert.alert('ایمیل نامعتبر', 'ایمیل را درست وارد کن.'); return; }
    setSending(true);
    const { error } = await supabase.auth.signInWithOtp({
      email: clean,
      options: { shouldCreateUser: true, emailRedirectTo: 'texra://auth-callback' },
    });
    setSending(false);
    if (error) Alert.alert('ارسال لینک ناموفق بود', error.message);
    else Alert.alert('ایمیل ارسال شد', 'لینک ورود را باز کن تا به اپلیکیشن TEXRA برگردی.');
  };

  if (loading) return <View style={[s.center, { backgroundColor: dark ? '#17212b' : '#f3f8fd' }]}><ActivityIndicator size="large" color={blue}/><Text style={s.muted}>در حال آماده‌سازی TEXRA…</Text></View>;
  if (!session) return <SafeAreaView style={[s.safe, { backgroundColor: dark ? '#17212b' : '#f3f8fd' }]}><StatusBar barStyle={dark ? 'light-content' : 'dark-content'}/><KeyboardAvoidingView style={s.center} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <View style={s.loginCard}><View style={s.logo}><Text style={s.logoText}>T</Text></View><Text style={s.brand}>TEXRA</Text><Text style={s.tagline}>THE FUTURE OF CONNECTION</Text><Text style={s.heading}>به TEXRA خوش آمدی</Text><Text style={s.muted}>مسیر ارتباطات جدید از اینجا آغاز می‌شود.</Text>
    <TextInput value={email} onChangeText={setEmail} placeholder="example@email.com" placeholderTextColor="#8b9aaa" keyboardType="email-address" autoCapitalize="none" style={s.input}/>
    <Pressable onPress={sendLogin} disabled={sending} style={s.primary}><Text style={s.primaryText}>{sending ? 'در حال ارسال…' : 'ارسال لینک ورود'}</Text></Pressable>
    <Text style={s.small}>برای ورود، لینک امن به ایمیلت ارسال می‌شود.</Text></View></KeyboardAvoidingView></SafeAreaView>;

  const title = screen === 'chats' ? 'گفتگوها' : screen === 'contacts' ? 'مخاطبین' : screen === 'settings' ? 'تنظیمات' : 'پروفایل';
  const tabs: {key:Screen;label:string;symbol:string}[] = [{key:'chats',label:'گفتگوها',symbol:'▤'},{key:'contacts',label:'مخاطبین',symbol:'♙'},{key:'settings',label:'تنظیمات',symbol:'⚙'},{key:'profile',label:'پروفایل',symbol:'●'}];
  return <SafeAreaView style={[s.safe, { backgroundColor: dark ? '#17212b' : '#eef6ff' }]}><StatusBar barStyle={dark ? 'light-content' : 'dark-content'}/>
    <View style={[s.header,{backgroundColor:dark?'#202b36':'#ffffff'}]}><View><Text style={[s.brandSmall,{color:dark?'#fff':'#15395e'}]}>TEXRA</Text><Text style={[s.muted,{color:dark?'#9eacb8':'#70808f'}]}>{title}</Text></View><Pressable onPress={()=>setScreen('profile')} style={s.avatar}><Text style={s.avatarText}>{profileName.slice(0,1)}</Text></Pressable></View>
    <View style={{flex:1,padding:16}}>
      {screen==='chats' && <><Text style={[s.heading,{color:dark?'#fff':'#17212b'}]}>گفتگوهای شما</Text><Text style={s.muted}>گفتگوها پس از اتصال کامل داده‌های حساب اینجا نمایش داده می‌شوند.</Text><View style={s.empty}><Text style={s.emptyIcon}>✉</Text><Text style={[s.heading,{fontSize:17,color:dark?'#fff':'#17212b'}]}>فضای گفتگوهای TEXRA</Text><Text style={s.muted}>در حال آماده‌سازی فهرست گفتگوها و پیام‌ها</Text></View></>}
      {screen==='contacts' && <><Text style={[s.heading,{color:dark?'#fff':'#17212b'}]}>مخاطبین</Text><Text style={s.muted}>جستجو و مدیریت مخاطبین در این بخش قرار می‌گیرد.</Text><View style={s.empty}><Text style={s.emptyIcon}>♙</Text><Text style={s.muted}>مخاطبین حساب بعد از اتصال این بخش نمایش داده می‌شوند.</Text></View></>}
      {screen==='settings' && <><Text style={[s.heading,{color:dark?'#fff':'#17212b'}]}>تنظیمات TEXRA</Text><View style={s.panel}><Text style={s.panelTitle}>ظاهر برنامه</Text><Pressable style={s.settingRow} onPress={()=>setDark(!dark)}><Text style={s.body}>حالت نمایش</Text><Text style={{color:blue,fontWeight:'700'}}>{dark?'تاریک':'روشن'}  · تغییر</Text></Pressable><View style={s.settingRow}><Text style={s.body}>حساب واردشده</Text><Text style={s.muted}>{session.user.email}</Text></View><Pressable style={s.settingRow} onPress={()=>setScreen('profile')}><Text style={s.body}>مشاهده پروفایل</Text><Text style={{color:blue}}>‹</Text></Pressable><Pressable style={s.settingRow} onPress={()=>supabase.auth.signOut()}><Text style={{color:'#df5965'}}>خروج از حساب</Text></Pressable></View></>}
      {screen==='profile' && <><Text style={[s.heading,{color:dark?'#fff':'#17212b'}]}>پروفایل</Text><View style={s.panel}><View style={[s.avatar,{width:70,height:70,alignSelf:'center',marginBottom:12}]}><Text style={[s.avatarText,{fontSize:26}]}>{profileName.slice(0,1)}</Text></View><Text style={[s.panelTitle,{textAlign:'center'}]}>{profileName}</Text><Text style={[s.muted,{textAlign:'center'}]}>{session.user.email}</Text><Text style={[s.muted,{textAlign:'center',marginTop:16}]}>ویرایش پروفایل، عکس، شناسه و امکانات دیگر در مرحله اتصال پروفایل منتقل می‌شوند.</Text></View></>}
    </View>
    <View style={[s.nav,{backgroundColor:dark?'#202b36':'#fff'}]}>{tabs.map(t=><Pressable key={t.key} onPress={()=>setScreen(t.key)} style={[s.navItem,screen===t.key&&s.navActive]}><Text style={{fontSize:19,color:screen===t.key?blue:(dark?'#9eacb8':'#70808f')}}>{t.symbol}</Text><Text style={{fontSize:10,color:screen===t.key?blue:(dark?'#9eacb8':'#70808f')}}>{t.label}</Text></Pressable>)}</View>
  </SafeAreaView>;
}

const s=StyleSheet.create({
 safe:{flex:1},center:{flex:1,alignItems:'center',justifyContent:'center',padding:22},loginCard:{width:'100%',maxWidth:420,background:'#fff',borderRadius:26,padding:25,alignItems:'center',elevation:5},logo:{width:64,height:64,borderRadius:21,background:blue,alignItems:'center',justifyContent:'center'},logoText:{color:'#fff',fontSize:34,fontWeight:'800'},brand:{fontSize:27,fontWeight:'900',letterSpacing:2,color:'#15395e',marginTop:10},tagline:{fontSize:9,letterSpacing:2,color:'#6e91b5',marginTop:2},heading:{fontSize:21,fontWeight:'800',marginTop:18,marginBottom:7},muted:{fontSize:12,color:'#70808f',marginTop:5,lineHeight:21},input:{width:'100%',height:50,borderRadius:14,background:'#f3f7fb',paddingHorizontal:15,marginTop:23,color:'#17212b',textAlign:'left'},primary:{width:'100%',height:49,borderRadius:14,background:blue,alignItems:'center',justifyContent:'center',marginTop:12},primaryText:{color:'#fff',fontWeight:'800'},small:{fontSize:10,color:'#8191a1',marginTop:15},header:{height:74,paddingHorizontal:18,flexDirection:'row',alignItems:'center',justifyContent:'space-between',elevation:2},brandSmall:{fontSize:20,fontWeight:'900',letterSpacing:1},avatar:{width:43,height:43,borderRadius:22,background:blue,alignItems:'center',justifyContent:'center'},avatarText:{color:'#fff',fontSize:19,fontWeight:'800'},empty:{flex:1,alignItems:'center',justifyContent:'center',gap:7,paddingBottom:50},emptyIcon:{fontSize:42,color:blue},panel:{background:'#fff',borderRadius:18,padding:16,marginTop:16},panelTitle:{fontSize:16,fontWeight:'800',color:'#17212b'},settingRow:{paddingVertical:16,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:'#dce5ed',flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},body:{fontSize:13,color:'#263b50'},nav:{height:72,marginHorizontal:12,marginBottom:7,borderRadius:22,flexDirection:'row',alignItems:'center',justifyContent:'space-around',elevation:5},navItem:{flex:1,height:58,alignItems:'center',justifyContent:'center',gap:3,borderRadius:15},navActive:{backgroundColor:'#e4f3ff'}
});
