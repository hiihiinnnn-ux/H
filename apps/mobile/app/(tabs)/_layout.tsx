import { Tabs } from 'expo-router';
import type { ColorValue } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { brand } from '@darb/shared';
import { useUi } from '../../src/ui';

function tabIcon(path: string) {
  return ({color}:{color:ColorValue|null})=><Svg width={23} height={23} viewBox="0 0 24 24" aria-hidden>
    <Path d={path} stroke={color ?? '#777B83'} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </Svg>;
}
export default function TabLayout() {
  const { locale,t,colors }=useUi();
  return <Tabs screenOptions={{headerTitle:brand[locale],headerTintColor:colors.text,
    headerStyle:{backgroundColor:colors.surface},tabBarStyle:{backgroundColor:colors.surface,borderTopColor:colors.line},tabBarActiveTintColor:colors.accent,
    tabBarInactiveTintColor:colors.muted,tabBarLabelStyle:{fontSize:11,fontWeight:'600'},tabBarHideOnKeyboard:true}}>
    <Tabs.Screen name="index" options={{title:t.home,tabBarIcon:tabIcon('m3 10 9-7 9 7v10h-6v-6H9v6H3Z')}} />
    <Tabs.Screen name="trips" options={{title:t.trips,tabBarIcon:tabIcon('M4 7h16l-4-4m4 14H4l4 4')}} />
    <Tabs.Screen name="groups" options={{title:t.groups,tabBarIcon:tabIcon('M15 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2m18 0v-2a4 4 0 0 0-3-3.9M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm5 3.7a4 4 0 0 0 0-7.4')}} />
    <Tabs.Screen name="tickets" options={{title:t.tickets,tabBarIcon:tabIcon('M3 5h18v4a3 3 0 0 0 0 6v4H3v-4a3 3 0 0 0 0-6Zm9 3v.1m0 3.9v.1m0 3.9v.1')}} />
    <Tabs.Screen name="profile" options={{title:t.profile,tabBarIcon:tabIcon('M4 21v-2a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v2m-4-14a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z')}} />
  </Tabs>;
}
