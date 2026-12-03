import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View, useColorScheme, type TextInputProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { ApiError, brand, currency, dateTime, messages } from '@darb/shared';
import { useSession } from './session';

export function useUi() {
  const { locale } = useSession();
  const dark = useColorScheme() === 'dark';
  const colors = { page:dark?'#111214':'#F4F4F5',surface:dark?'#202124':'#FFFFFF',text:dark?'#FAFAFA':'#202124',
    muted:dark?'#BBBBBF':'#50535D',line:dark?'#44464F':'#D5D5D9',accent:brand.colors.red };
  return { locale, colors, rtl:locale==='ar', t:messages[locale], say:(ar:string,en:string)=>locale==='ar'?ar:en,
    date:(value:string)=>dateTime(value,locale), money:(value:number)=>currency(value,locale) };
}
export function useRun() {
  const { say, t }=useUi();
  const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [success,setSuccess]=useState('');
  async function run(work:()=>Promise<unknown>, message?:string) {
    setBusy(true);setError('');setSuccess('');
    try { await work();if(message)setSuccess(message); }
    catch (cause) {
      const labels:Record<string,string>={
        verification_required:say('فعّل بريدك أو رقم الموبايل أولاً.','Verify your email or mobile first.'),
        seat_unavailable:say('المقعد انحجز. اختار مقعد ثاني.','That seat was taken. Choose another.'),
        mfa_required:say('أدخل رمز المصادقة.','Enter your authenticator code.'),
        invalid_credentials:say('بيانات الدخول غير صحيحة.','The sign-in details are incorrect.'),
        already_boarded:say('تم تأكيد الصعود لهذه التذكرة.','Boarding was already recorded.'),
        sms_unavailable:say('خدمة الرسائل غير متاحة حالياً.','SMS delivery is unavailable.'),
        email_unavailable:say('خدمة البريد غير متاحة حالياً.','Email delivery is unavailable.'),
        invalid_code:say('الرمز غير صالح.','The code is invalid.'),
      };
      setError(cause instanceof ApiError ? labels[cause.code] ?? t.failed : t.unavailable);
    } finally {setBusy(false);}
  }
  return {busy,error,success,run};
}
export function Screen({title,children,refresh,refreshing=false}:{title:string;children:ReactNode;refresh?:()=>void;refreshing?:boolean}) {
  const {colors}=useUi();
  return <SafeAreaView style={{flex:1,backgroundColor:colors.page}} edges={['left','right','bottom']}>
    <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={styles.scroll}
      refreshControl={refresh ? <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} colors={[colors.accent]} /> : undefined}>
      <Copy heading>{title}</Copy>{children}
    </ScrollView>
  </SafeAreaView>;
}
export function Sheet({title,children,close}:{title:string;children:ReactNode;close:()=>void}) {
  const {colors,t}=useUi();
  return <Modal visible transparent onRequestClose={close} statusBarTranslucent>
    <View style={styles.modal}>
      <Pressable style={StyleSheet.absoluteFill} accessible={false} onPress={close} />
      <SafeAreaView accessibilityViewIsModal edges={['bottom','left','right']} style={[styles.sheet,{backgroundColor:colors.surface}]}>
        <Copy heading>{title}</Copy>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetScroll}>{children}</ScrollView>
        <Button quiet title={t.close} press={close} />
      </SafeAreaView>
    </View>
  </Modal>;
}
export function Copy({children,heading=false,muted=false}:{children:ReactNode;heading?:boolean;muted?:boolean}) {
  const {colors,rtl}=useUi();
  return <Text accessibilityRole={heading?'header':undefined} style={{color:muted?colors.muted:colors.text,
    textAlign:rtl?'right':'left',writingDirection:rtl?'rtl':'ltr',fontFamily:brand.typography.native,
    fontSize:heading?25:15,lineHeight:heading?32:22,fontWeight:heading?'800':'400'}}>{children}</Text>;
}
export function Card({children}:{children:ReactNode}) {
  const {colors}=useUi();
  return <View style={[styles.card,{backgroundColor:colors.surface,borderColor:colors.line}]}>{children}</View>;
}
export function Button({title,press,disabled=false,quiet=false,selected=false}:{
  title:string;press:()=>void;disabled?:boolean;quiet?:boolean;selected?:boolean;
}) {
  const {colors}=useUi();
  return <Pressable accessibilityRole="button" accessibilityState={{disabled,selected}} disabled={disabled}
    onPress={()=>{void Haptics.selectionAsync().catch(()=>undefined);press();}}
    style={({pressed})=>[styles.button,{backgroundColor:quiet?colors.surface:'#BD2033',
      borderColor:selected?colors.accent:quiet?colors.line:'transparent',opacity:disabled?.5:pressed?.78:1}]}>
    <Text style={{color:quiet?colors.text:'#FFFFFF',fontWeight:'700',textAlign:'center'}}>{title}</Text>
  </Pressable>;
}
export function Input({label,...props}:TextInputProps & {label:string}) {
  const {colors,rtl}=useUi();
  return <View style={{gap:3}}><Copy>{label}</Copy><TextInput {...props} accessibilityLabel={label}
    style={[styles.input,{color:colors.text,borderColor:colors.line,textAlign:rtl?'right':'left'},props.multiline&&{minHeight:86}]} /></View>;
}
export function Notice({busy,error,success}:{busy?:boolean;error?:string;success?:string}) {
  const {colors}=useUi();
  return <>{busy&&<ActivityIndicator color={colors.accent} accessibilityLabel="Loading" />}
    {!!error&&<Text accessibilityRole="alert" style={{color:colors.text,borderColor:colors.accent,borderWidth:1,padding:9,borderRadius:8}}>{error}</Text>}
    {!!success&&<Copy>{success}</Copy>}</>;
}
const styles=StyleSheet.create({
  scroll:{padding:18,gap:14},card:{padding:16,gap:10,borderWidth:1,borderRadius:15},
  modal:{flex:1,justifyContent:'flex-end',backgroundColor:'#11121499'},
  sheet:{maxHeight:'75%',padding:18,borderTopStartRadius:24,borderTopEndRadius:24,gap:10},
  sheetScroll:{paddingVertical:6,gap:8},
  button:{minHeight:46,borderWidth:1,borderRadius:10,paddingHorizontal:12,paddingVertical:9,justifyContent:'center'},
  input:{minHeight:46,borderWidth:1,borderRadius:9,paddingHorizontal:12,paddingVertical:8},
});
