import type { ReactNode } from 'react';
import { Tabs } from 'expo-router';
import { Text, type ColorValue } from 'react-native';
import { brand } from '@darb/shared';
import { useUi } from '../../src/ui';

function glyph(symbol: ReactNode) {
  return ({color}:{color:ColorValue|null})=><Text aria-hidden style={{fontSize:20,color:color??undefined,fontWeight:'700'}}>{symbol}</Text>;
}
export default function TabLayout() {
  const { locale,t,colors }=useUi();
  return <Tabs screenOptions={{headerTitle:brand[locale],headerTintColor:colors.text,
    headerStyle:{backgroundColor:colors.surface},tabBarStyle:{backgroundColor:colors.surface},tabBarActiveTintColor:colors.accent,
    tabBarInactiveTintColor:colors.muted,tabBarLabelStyle:{fontSize:10},tabBarHideOnKeyboard:true}}>
    <Tabs.Screen name="index" options={{title:t.home,tabBarIcon:glyph('⌂')}} />
    <Tabs.Screen name="trips" options={{title:t.trips,tabBarIcon:glyph('↔')}} />
    <Tabs.Screen name="groups" options={{title:t.groups,tabBarIcon:glyph('▦')}} />
    <Tabs.Screen name="tickets" options={{title:t.tickets,tabBarIcon:glyph('▤')}} />
    <Tabs.Screen name="profile" options={{title:t.profile,tabBarIcon:glyph('●')}} />
  </Tabs>;
}
