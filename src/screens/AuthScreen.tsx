import React, { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { PopupSheet } from '../components/kit/Popup';
import { Text, TextInput } from '../components/T';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useT } from '../i18n';
import { DotPill, DotTitle, dotText, useDot } from './onboarding/kit';
import { Cta, FlowTop } from './onboarding/Flow';
import { useWelcomeScale, WelcomeFrame } from './onboarding/Onboarding';
import { chooseUsername, cleanUsername, continueAsGuest, EMAIL_RE, PASSWORD_MIN, resendCode, resetFinish, resetStart, signIn, signInEmail, signInWithGoogle, signUp, USERNAME_RE, usernameExists, verifyCode } from '../data/auth';
import { Tap } from '../components/Tap';

// Sign-in screen (first launch, or after Sign out). 27/11: redesigned as the first welcome screen — Pop Lilac poster
// "PLAY WHAT [YOU] LOVE" with the ZYX sticker and a big record on the right; always this look, whatever the theme.
//  - 3 choices: Google, a ZYX account, guest
// ZYX account: username → existing: password; new: "create a new account?" → Gmail + password twice → 6-digit code
// preview: opened from the admin screen; the buttons only move on, nothing signs in or out.

const TEXT = '#0E0E0E';
const SUB = 'rgba(17,17,17,0.65)';
const RED = '#B3261E';

// verify: nhập mã 6 số gửi về Gmail. pick: đăng nhập Google lần đầu, chọn username
// forgot: the code sent to the account's email + a new password (11/12)
type Step = 'choose' | 'username' | 'login' | 'signup' | 'verify' | 'pick' | 'forgot';

// onBack: back to the language step (first run only)
export function AuthScreen({ onDone, preview, onBack }: { onDone: () => void; preview?: boolean; onBack?: () => void }) {
  const t = useT();
  const d = useDot(); // 16/12: drawn in the Dot style, light or dark with the phone
  const scale = useWelcomeScale();

  const [step, setStep] = useState<Step>('choose');
  const [loginId, setLoginId] = useState(''); // the sign-in field: a username or an email
  const [showPass, setShowPass] = useState(false);
  const [resetHint, setResetHint] = useState(''); // masked email the reset code went to
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [askCreate, setAskCreate] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [pendingEmail, setPendingEmail] = useState(''); // Gmail đang chờ nhập mã
  const [cooldown, setCooldown] = useState(0); // giây còn lại mới được gửi lại mã
  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);
  const goVerify = (mail: string) => {
    setPendingEmail(mail);
    setCode('');
    setError(null);
    setStep('verify');
    setCooldown(60);
  };
  const errText = (r: string) => t(r === 'network' ? 'auth.network' : 'auth.serverError');

  const reset = (to: Step) => {
    setStep(to);
    setPass('');
    setPass2('');
    setEmail('');
    setError(null);
  };

  // Bước 1: kiểm tra username
  const checkUsername = async () => {
    if (!USERNAME_RE.test(username)) return setError(t('auth.badUsername'));
    setError(null);
    setBusy(true);
    const exists = await usernameExists(username);
    setBusy(false);
    if (exists === 'network') return setError(t('auth.network'));
    if (exists === 'unknown') return setError(t('auth.serverError'));
    if (exists) setStep('login');
    else setAskCreate(true); // popup: username chưa tồn tại, tạo mới?
  };

  const login = async () => {
    if (!pass) return setError(t('auth.needPassword'));
    setBusy(true);
    const r = await signIn(username, pass);
    setBusy(false);
    if (r === 'ok') onDone();
    else if (typeof r === 'object') goVerify(r.verify); // chưa nhập mã xác nhận lần trước: gửi lại mã
    else setError(r === 'wrong' ? t('auth.wrongPassword') : errText(r));
  };

  const create = async () => {
    if (!EMAIL_RE.test(email.trim())) return setError(t('auth.badEmail'));
    if (pass.length < PASSWORD_MIN) return setError(t('auth.shortPassword', { n: PASSWORD_MIN }));
    if (pass !== pass2) return setError(t('auth.mismatch'));
    setError(null);
    setBusy(true);
    const r = await signUp(username, email, pass);
    setBusy(false);
    if (r === 'ok') onDone();
    else if (r === 'verify') goVerify(email.trim());
    else if (r === 'taken') {
      reset('username');
      setError(t('auth.taken'));
    } else setError(t(r === 'emailTaken' ? 'auth.emailTaken' : r === 'network' ? 'auth.network' : 'auth.serverError'));
  };

  // Nhập mã 6 số
  const verify = async () => {
    // Supabase gửi mã 6 hoặc 8 số tuỳ cài đặt "Email OTP Length" → nhận cả hai
    if (!/^\d{6,8}$/.test(code)) return setError(t('auth.badCode'));
    setBusy(true);
    const r = await verifyCode(username, pendingEmail, code);
    setBusy(false);
    if (r === 'ok') onDone();
    else setError(r === 'wrong' ? t('auth.wrongCode') : errText(r));
  };
  const resend = async () => {
    if (cooldown > 0) return;
    setError(null);
    const r = await resendCode(pendingEmail);
    if (r === 'ok') {
      setCooldown(60);
      setNote(t('auth.codeResent'));
    } else setError(r === 'tooSoon' ? t('auth.tooSoon') : errText(r));
  };

  // The sign-in screen itself: username or email + password
  const quickSignIn = async () => {
    if (preview) return onDone();
    const l = loginId.trim();
    if (!l) return setError(t('flow.signin.needLogin'));
    if (!pass) return setError(t('auth.needPassword'));
    setError(null);
    setBusy(true);
    const byMail = l.includes('@');
    const name = cleanUsername(l);
    const r = byMail ? await signInEmail(l, pass) : await signIn(name, pass);
    setBusy(false);
    if (r === 'ok') onDone();
    else if (r === 'pickUsername') {
      setUsername('');
      setStep('pick');
    } else if (typeof r === 'object') {
      if (byMail) return setError(errText('unknown'));
      setUsername(name);
      goVerify(r.verify);
    } else setError(r === 'wrong' ? t('flow.signin.wrong') : errText(r));
  };
  // Forgot password: the server sends a code to the account's own email
  const forgot = async () => {
    if (preview || busy) return;
    const l = loginId.trim();
    if (!l) return setError(t('flow.signin.needLogin'));
    setError(null);
    setBusy(true);
    const r = await resetStart(l);
    setBusy(false);
    if (r.kind === 'sent') {
      setResetHint(r.hint);
      setCode('');
      setPass('');
      setStep('forgot');
      setCooldown(60);
    } else setError(r.kind === 'none' ? t('flow.reset.none') : r.kind === 'google' ? t('flow.reset.google') : r.kind === 'soon' ? t('flow.reset.soon') : errText(r.kind));
  };
  const changePassword = async () => {
    if (!/^\d{6,8}$/.test(code)) return setError(t('auth.badCode'));
    if (pass.length < PASSWORD_MIN) return setError(t('auth.shortPassword', { n: PASSWORD_MIN }));
    setBusy(true);
    const r = await resetFinish(loginId, code, pass);
    setBusy(false);
    if (r === 'ok') onDone();
    else setError(r === 'wrong' ? t('auth.wrongCode') : r === 'weak' ? t('auth.shortPassword', { n: PASSWORD_MIN }) : errText(r));
  };
  const resendReset = async () => {
    if (cooldown > 0) return;
    const r = await resetStart(loginId);
    if (r.kind === 'sent') setCooldown(60);
    else setError(r.kind === 'soon' ? t('flow.reset.soon') : errText('unknown'));
  };

  // Google
  const google = async () => {
    if (preview) return onDone();
    if (busy) return;
    setNote(null);
    setBusy(true);
    const r = await signInWithGoogle();
    setBusy(false);
    if (r === 'ok') onDone();
    else if (r === 'pickUsername') {
      setUsername('');
      setError(null);
      setStep('pick');
    } else setNote(r === 'cancelled' ? t('flow.signin.googleFail') : errText(r)); // 11/12: a sign-in that never came back used to fail silently
  };
  const pick = async () => {
    if (!USERNAME_RE.test(username)) return setError(t('auth.badUsername'));
    setBusy(true);
    const r = await chooseUsername(username);
    setBusy(false);
    if (r === 'ok') onDone();
    else setError(r === 'taken' ? t('auth.usernameTaken') : r === 'invalid' ? t('auth.badUsername') : errText(r));
  };

  const guest = () => {
    if (!preview) continueAsGuest();
    onDone();
  };

  const field = (
    value: string,
    onChange: (v: string) => void,
    placeholder: string,
    icon: React.ComponentProps<typeof Ionicons>['name'],
    opts: { secure?: boolean; email?: boolean; editable?: boolean; onSubmit?: () => void; autoFocus?: boolean } = {}
  ) => (
    <View style={[styles.field, d.well, opts.editable === false && { opacity: 0.6 }]}>
      <Ionicons name={icon} size={18} color={d.t2} />
      <TextInput
        value={value}
        onChangeText={(v) => {
          onChange(v);
          setError(null);
        }}
        placeholder={placeholder}
        placeholderTextColor={d.t2}
        secureTextEntry={opts.secure}
        keyboardType={opts.email ? 'email-address' : 'default'}
        autoCapitalize="none"
        autoCorrect={false}
        editable={opts.editable !== false}
        autoFocus={opts.autoFocus}
        returnKeyType="go"
        onSubmitEditing={opts.onSubmit}
        style={[styles.input, dotText(16), { color: d.ink }]}
      />
    </View>
  );

  const mainButton = (label: string, onPress: () => void) =>
    busy ? <ActivityIndicator color={d.ink} style={{ height: 58 }} /> : <View style={{ marginTop: 6 }}><Cta label={label} onPress={onPress} /></View>;


  return (
    <WelcomeFrame>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        {step === 'choose' ? (
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1 }}>
            <Animated.View entering={FadeInDown.duration(360)} style={{ flex: 1 }}>
              <FlowTop at={1} onBack={onBack} />
              <DotTitle size={46 * scale}>{t('flow.signin.title')}</DotTitle>
              <Text style={[styles.sub, dotText(14), { color: d.t2 }]}>{t('flow.signin.sub')}</Text>

              <DotPill label={t('flow.signin.google')} onPress={google} icon={<Ionicons name="logo-google" size={19} color={d.ink} />} disabled={busy} />
              <View style={styles.or}>
                <View style={[styles.orLine, { backgroundColor: d.line }]} />
                <Text style={[dotText(13), { color: d.t2 }]}>{t('flow.signin.or')}</Text>
                <View style={[styles.orLine, { backgroundColor: d.line }]} />
              </View>

              <View style={[styles.field, d.well]}>
                <TextInput
                  value={loginId}
                  onChangeText={(v) => {
                    setLoginId(v.replace(/\s/g, ''));
                    setError(null);
                  }}
                  placeholder={t('flow.signin.login')}
                  placeholderTextColor={d.t2}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  textContentType="username"
                  returnKeyType="next"
                  style={[styles.input, dotText(16), { color: d.ink }]}
                />
              </View>
              <View style={[styles.field, d.well, { marginTop: 10 }]}>
                <TextInput
                  value={pass}
                  onChangeText={(v) => {
                    setPass(v);
                    setError(null);
                  }}
                  placeholder={t('auth.password')}
                  placeholderTextColor={d.t2}
                  secureTextEntry={!showPass}
                  autoCapitalize="none"
                  autoCorrect={false}
                  textContentType="password"
                  returnKeyType="go"
                  onSubmitEditing={quickSignIn}
                  style={[styles.input, dotText(16), { color: d.ink }]}
                />
                <Pressable onPress={() => setShowPass((v) => !v)} hitSlop={10} accessibilityRole="button">
                  <Text style={[dotText(14, true), { color: d.ink }]}>{t(showPass ? 'flow.signin.hide' : 'flow.signin.show')}</Text>
                </Pressable>
              </View>
              <Pressable onPress={forgot} hitSlop={8} accessibilityRole="button" style={{ alignSelf: 'flex-end', marginTop: 10, marginBottom: 14 }}>
                <Text style={[styles.link, dotText(14), { color: d.ink, textDecorationColor: d.t2 }]}>{t('flow.signin.forgot')}</Text>
              </Pressable>

              {error && <Text style={[styles.error, dotText(14, true), { color: d.red, marginBottom: 10 }]}>{error}</Text>}
              {note && <Text style={[styles.error, dotText(14), { color: d.t2, marginBottom: 10 }]}>{note}</Text>}
              <Cta label={t('auth.signIn')} onPress={quickSignIn} busy={busy} />

              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 16, gap: 12 }}>
                <Pressable onPress={() => (preview ? onDone() : reset('username'))} hitSlop={8} accessibilityRole="button">
                  <Text style={[styles.link, dotText(14), { color: d.ink, textDecorationColor: d.t2 }]}>{t('flow.signin.create')}</Text>
                </Pressable>
                <Pressable onPress={guest} hitSlop={8} accessibilityRole="button">
                  <Text style={[styles.link, dotText(14), { color: d.ink, textDecorationColor: d.t2 }]}>{t('flow.signin.guest')}</Text>
                </Pressable>
              </View>
            </Animated.View>
          </ScrollView>
        ) : (
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1 }}>
            <Animated.View entering={FadeIn.duration(250)} style={{ gap: 12 }}>
              <Tap kind="button" radius={14} onPress={() => reset('choose')} hitSlop={10} style={styles.back}>
                <Ionicons name="chevron-back" size={18} color={d.ink} />
                <Text style={[dotText(15, true), { color: d.ink }]}>{t('auth.otherWays')}</Text>
              </Tap>
              <DotTitle size={42 * scale} style={{ marginTop: 8, marginBottom: 6 }}>
                {step === 'signup'
                  ? t('auth.createTitle')
                  : step === 'login'
                    ? t('auth.welcomeBack')
                    : step === 'forgot'
                      ? t('flow.reset.title')
                      : step === 'verify'
                      ? t('auth.verifyTitle')
                      : step === 'pick'
                        ? t('auth.pickTitle')
                        : t('auth.zyx')}
              </DotTitle>

              {/* 6-digit code sent to Gmail */}
              {(step === 'verify' || step === 'forgot') && (
                <>
                  <Text style={[styles.hint, dotText(15), { color: d.ink }]}>{step === 'forgot' ? t('flow.reset.sent', { email: resetHint }) : t('auth.verifyBody', { email: pendingEmail })}</Text>
                  <View style={[styles.field, d.well]}>
                    <Ionicons name="keypad-outline" size={18} color={d.t2} />
                    <TextInput
                      value={code}
                      onChangeText={(v) => {
                        setCode(v.replace(/\D/g, '').slice(0, 8));
                        setError(null);
                      }}
                      placeholder="00000000"
                      placeholderTextColor={d.t2}
                      keyboardType="number-pad"
                      textContentType="oneTimeCode"
                      autoComplete="one-time-code"
                      maxLength={8}
                      autoFocus
                      onSubmitEditing={step === 'forgot' ? undefined : verify}
                      style={[styles.input, dotText(22, true), { color: d.ink, letterSpacing: 8 }]}
                    />
                  </View>
                </>
              )}

              {step === 'forgot' && field(pass, setPass, t('flow.reset.newPass'), 'lock-closed-outline', { secure: true, onSubmit: changePassword })}
              {step === 'forgot' && <Text style={[styles.hint, dotText(13), { color: d.t2 }]}>{t('flow.reset.google')}</Text>}

              {/* First Google sign-in: choose a username */}
              {step === 'pick' && <Text style={[styles.hint, dotText(15), { color: d.ink }]}>{t('auth.pickBody')}</Text>}
              {step === 'pick' && field(username, (v) => setUsername(cleanUsername(v)), t('auth.username'), 'at', { onSubmit: pick, autoFocus: true })}

              {/* Username (ZYX account). Editing it goes back to the check step */}
              {(step === 'username' || step === 'login' || step === 'signup') &&
                field(
                  username,
                  (v) => {
                    setUsername(cleanUsername(v));
                    if (step !== 'username') reset('username');
                  },
                  t('auth.username'),
                  'at',
                  { onSubmit: step === 'username' ? checkUsername : undefined, autoFocus: step === 'username' }
                )}

              {step === 'login' && field(pass, setPass, t('auth.password'), 'lock-closed-outline', { secure: true, onSubmit: login, autoFocus: true })}

              {step === 'signup' && (
                <>
                  {field(email, setEmail, 'Gmail', 'mail-outline', { email: true, autoFocus: true })}
                  {field(pass, setPass, t('auth.password'), 'lock-closed-outline', { secure: true })}
                  {field(pass2, setPass2, t('auth.password2'), 'lock-closed-outline', { secure: true, onSubmit: create })}
                </>
              )}

              {error && <Text style={[styles.error, dotText(14, true), { color: d.red }]}>{error}</Text>}

              {step === 'username' && mainButton(t('auth.continue'), checkUsername)}
              {step === 'login' && mainButton(t('auth.signIn'), login)}
              {step === 'signup' && mainButton(t('auth.create'), create)}
              {step === 'verify' && mainButton(t('auth.verify'), verify)}
              {step === 'forgot' && mainButton(t('flow.reset.change'), changePassword)}
              {step === 'forgot' && (
                <Tap kind="button" radius={14} onPress={resendReset} disabled={cooldown > 0} hitSlop={8} style={{ alignSelf: 'center', marginTop: 4 }}>
                  <Text style={[dotText(15, true), { color: cooldown > 0 ? d.t2 : d.ink, textDecorationLine: cooldown > 0 ? 'none' : 'underline' }]}>
                    {cooldown > 0 ? t('auth.resendIn', { n: cooldown }) : t('auth.resend')}
                  </Text>
                </Tap>
              )}
              {step === 'verify' && (
                <Tap kind="button" radius={14} onPress={resend} disabled={cooldown > 0} hitSlop={8} style={{ alignSelf: 'center', marginTop: 4 }}>
                  <Text style={[dotText(15, true), { color: cooldown > 0 ? d.t2 : d.ink, textDecorationLine: cooldown > 0 ? 'none' : 'underline' }]}>
                    {cooldown > 0 ? t('auth.resendIn', { n: cooldown }) : t('auth.resend')}
                  </Text>
                </Tap>
              )}
              {step === 'verify' && note && <Text style={[styles.error, dotText(14), { color: d.t2, textAlign: 'center' }]}>{note}</Text>}
              {step === 'pick' && mainButton(t('auth.finish'), pick)}
              <Text style={[styles.localNote, dotText(12), { color: d.t2 }]}>{t('auth.localNote')}</Text>
            </Animated.View>
          </ScrollView>
        )}
      </KeyboardAvoidingView>

      {/* Popup: username does not exist yet → create a new account? */}
      {askCreate && (
        <PopupSheet
          name="AuthScreen"
          look={{ dark: d.dark, sheet: d.dark ? '#1C1C1C' : '#FBFBFA', ink: d.ink, soft: d.t2, fill: d.dark ? '#2E2E2E' : '#DFDFDC', accent: d.ink, onAccent: d.bg, danger: d.red, dangerFill: d.red, radius: 40, btnR: 26, edge: null, frame: { boxShadow: '0px -6px 40px rgba(0,0,0,0.3)' } }}
          onClose={() => setAskCreate(false)}
          head={
            <View>
              <View style={{ paddingTop: 50, alignItems: 'center' }}>
                <View style={{ width: 104, height: 104, borderRadius: 52, borderWidth: 2.5, borderStyle: 'dashed', borderColor: d.t2, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="person-outline" size={44} color={d.t2} />
                </View>
              </View>
              <Text style={[dotText(20, true), { color: d.ink, textAlign: 'center', marginTop: 22, paddingHorizontal: 32 }]}>{t('popup.free', { name: username })}</Text>
              <Text style={[dotText(15), { color: d.t2, textAlign: 'center', marginTop: 6, paddingHorizontal: 32 }]}>{t('popup.freeMsg')}</Text>
            </View>
          }
        >
          {(close) => (
            <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 20, paddingTop: 24, paddingBottom: 20 }}>
              <DotPill label={t('popup.goBack')} onPress={() => close()} style={{ flex: 1 }} />
              <View style={{ flex: 1 }}><Cta label={t('popup.createAcc')} onPress={() => close(() => reset('signup'))} /></View>
            </View>
          )}
        </PopupSheet>
      )}
    </WelcomeFrame>
  );
}

const styles = StyleSheet.create({
  sub: { color: '#1D1730', fontSize: 13.5, lineHeight: 19, marginTop: 9, marginBottom: 16 },
  or: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 18, marginBottom: 12 },
  orLine: { flex: 1, height: StyleSheet.hairlineWidth },
  link: { textDecorationLine: 'underline' },
  back: { flexDirection: 'row', alignItems: 'center', gap: 2, alignSelf: 'flex-start' },
  hint: { color: TEXT, fontSize: 15, lineHeight: 21, fontWeight: '600' },
  field: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 18, borderCurve: 'continuous', paddingHorizontal: 16, height: 54 },
  input: { flex: 1, color: TEXT, fontSize: 16, paddingVertical: 0 },
  error: { color: RED, fontSize: 14, fontWeight: '700', marginTop: 2 },
  localNote: { color: SUB, fontSize: 12, textAlign: 'center', marginTop: 8, lineHeight: 16 },
  backdrop: { flex: 1, backgroundColor: 'rgba(17,17,17,0.55)', alignItems: 'center', justifyContent: 'center', padding: 28 },
  dialog: { width: '100%', maxWidth: 360, borderRadius: 24, borderCurve: 'continuous', padding: 22, alignItems: 'center' },
  dialogTitle: { color: TEXT, fontSize: 19, fontWeight: '900', marginTop: 10, textAlign: 'center' },
  dialogText: { color: TEXT, fontSize: 15, marginTop: 8, textAlign: 'center', lineHeight: 21 },
});
