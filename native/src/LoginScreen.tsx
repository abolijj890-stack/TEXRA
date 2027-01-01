import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import { supabase } from './supabase';

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const acceptLink = async (url: string | null) => {
      if (!url) return;
      try {
        const hash = url.includes('#') ? url.split('#')[1] : '';
        const params = new URLSearchParams(hash || url.split('?')[1] || '');
        const access_token = params.get('access_token');
        const refresh_token = params.get('refresh_token');
        if (access_token && refresh_token) {
          const { error } = await supabase.auth.setSession({ access_token, refresh_token });
          if (error) throw error;
        }
      } catch (error: any) {
        setNotice(error?.message || 'ورود از طریق لینک انجام نشد.');
      }
    };
    Linking.getInitialURL().then(acceptLink);
    const sub = Linking.addEventListener('url', event => acceptLink(event.url));
    return () => sub.remove();
  }, []);

  const sendLink = async () => {
    const normalized = email.trim().toLowerCase();
    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(normalized)) {
      setNotice('لطفاً ایمیل معتبر وارد کن.');
      return;
    }
    setBusy(true);
    setNotice('در حال ارسال لینک ورود…');
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: normalized,
        options: { shouldCreateUser: true, emailRedirectTo: 'texra://auth-callback' },
      });
      if (error) throw error;
      setNotice('لینک ورود به ایمیلت ارسال شد. ایمیلت را بررسی کن.');
    } catch (error: any) {
      setNotice('خطا در ارسال ایمیل: ' + (error?.message || 'خطای ناشناخته'));
    } finally {
      setBusy(false);
    }
  };

  return <View style={styles.root}>
    <StatusBar barStyle="light-content" backgroundColor="#101923" />
    <View style={styles.brandMark}><Text style={styles.brandT}>T</Text></View>
    <Text style={styles.brand}>TEXRA</Text>
    <Text style={styles.subtitle}>ارتباطات، یکجا</Text>
    <View style={styles.card}>
      <Text style={styles.heading}>ورود به تکسرا</Text>
      <Text style={styles.help}>برای ورود، ایمیل حساب خود را وارد کن. لینک امن ورود برایت ارسال می‌شود.</Text>
      <TextInput
        value={email}
        onChangeText={setEmail}
        placeholder="آدرس ایمیل"
        placeholderTextColor="#8190a3"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        textContentType="emailAddress"
        style={styles.input}
      />
      <Pressable disabled={busy} onPress={sendLink} style={[styles.button, busy && { opacity: 0.6 }]}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>ارسال لینک ورود</Text>}
      </Pressable>
      {!!notice && <Text style={styles.notice}>{notice}</Text>}
    </View>
    <Text style={styles.footer}>TEXRA · ارتباط ساده و امن</Text>
  </View>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#101923', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  brandMark: { width: 64, height: 64, borderRadius: 20, backgroundColor: '#1685df', alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  brandT: { color: '#fff', fontSize: 48, lineHeight: 54, fontWeight: '900', fontStyle: 'italic' },
  brand: { color: '#f3f7fc', fontSize: 28, fontWeight: '900', letterSpacing: 2 },
  subtitle: { color: '#aab7c7', fontSize: 13, marginTop: 5, marginBottom: 36 },
  card: { width: '100%', maxWidth: 420, backgroundColor: '#172432', borderRadius: 24, borderWidth: 1, borderColor: '#2b3c4d', padding: 22 },
  heading: { color: '#f3f7fc', fontSize: 21, fontWeight: '800', textAlign: 'right' },
  help: { color: '#aab7c7', fontSize: 13, lineHeight: 23, textAlign: 'right', marginTop: 9, marginBottom: 20 },
  input: { minHeight: 52, borderRadius: 14, borderWidth: 1, borderColor: '#3a4b5d', backgroundColor: '#101923', color: '#fff', paddingHorizontal: 14, textAlign: 'left', fontSize: 15 },
  button: { minHeight: 52, borderRadius: 14, backgroundColor: '#1685df', alignItems: 'center', justifyContent: 'center', marginTop: 14 },
  buttonText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  notice: { color: '#c3d7e9', textAlign: 'right', lineHeight: 22, fontSize: 12, marginTop: 14 },
  footer: { color: '#718096', fontSize: 11, position: 'absolute', bottom: 28 },
});
