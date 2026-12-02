import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SessionProvider } from '../src/session';
import { useUi } from '../src/ui';
import '../src/gps';

function Navigation() {
  const { colors,t }=useUi();
  return <><StatusBar style="auto" /><Stack screenOptions={{headerStyle:{backgroundColor:colors.surface},headerTintColor:colors.text,
    contentStyle:{backgroundColor:colors.page}}}>
    <Stack.Screen name="(tabs)" options={{headerShown:false}} />
    <Stack.Screen name="driver" options={{title:t.driver}} />
    <Stack.Screen name="ticket/[id]" options={{title:t.tickets}} />
  </Stack></>;
}
export default function Root() { return <SessionProvider><Navigation /></SessionProvider>; }
