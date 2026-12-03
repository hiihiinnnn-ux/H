import { createContext, useContext, useEffect, useEffectEvent, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import * as SecureStore from 'expo-secure-store';
import { ApiError, client, type Actor, type Credentials, type Locale, type Ticket } from '@darb/shared';
import { mayUseOfflineTicket, networkUnavailable } from './ticket-sync';

const tokenKey = 'darb.session';
const apiBase = process.env.EXPO_PUBLIC_API_URL ?? (__DEV__ ? 'http://10.0.2.2:4000/v1/' : '');
let currentToken: string | null = null;
export const api = client(apiBase, () => currentToken);
export const getStoredToken = () => SecureStore.getItemAsync(tokenKey);
export function backgroundApi(token: string) { return client(apiBase, () => token); }
const profileKey = 'darb.profile';
const ticketListKey = (id: string) => `darb.tickets.${id}`;
const ticketKey = (id: string, ticket: string) => `darb.ticket.${id}.${ticket}`;
let pendingCache = Promise.resolve();
function updateCache(work: () => Promise<void>) {
  const next = pendingCache.then(work, work);
  pendingCache = next.catch(() => undefined);
  return next;
}

export async function savedTickets(id: string) {
  const list = JSON.parse(await SecureStore.getItemAsync(ticketListKey(id)) ?? '[]') as string[];
  const results = await Promise.all(list.map(async key => {
    const stored = await SecureStore.getItemAsync(ticketKey(id,key));
    return stored ? JSON.parse(stored) as Ticket : null;
  }));
  return results.filter((ticket): ticket is Ticket => !!ticket);
}
export function saveTicket(id: string, ticket: Ticket) {
  return updateCache(async () => {
    const initial = JSON.parse(await SecureStore.getItemAsync(ticketListKey(id)) ?? '[]') as string[];
    const list = [ticket.id, ...initial.filter(key=>key!==ticket.id)];
    await SecureStore.setItemAsync(ticketKey(id,ticket.id), JSON.stringify(ticket));
    await SecureStore.setItemAsync(ticketListKey(id),JSON.stringify(list.slice(0,24)));
    await Promise.all(list.slice(24).map(key=>SecureStore.deleteItemAsync(ticketKey(id,key))));
  });
}
export function removeSavedTicket(id: string, bookingId: string) {
  return updateCache(async () => {
    const list = JSON.parse(await SecureStore.getItemAsync(ticketListKey(id)) ?? '[]') as string[];
    await SecureStore.deleteItemAsync(ticketKey(id,bookingId));
    await SecureStore.setItemAsync(ticketListKey(id),JSON.stringify(list.filter(key=>key!==bookingId)));
  });
}
function clearTickets(id: string) {
  return updateCache(async () => {
    const list = JSON.parse(await SecureStore.getItemAsync(ticketListKey(id)) ?? '[]') as string[];
    await Promise.all([...list.map(key=>SecureStore.deleteItemAsync(ticketKey(id,key))),SecureStore.deleteItemAsync(ticketListKey(id))]);
  });
}

type Session = {
  locale: Locale; changeLocale: () => void; actor: Actor | null; ready: boolean; offline: boolean;
  signIn: (path: string, input: unknown) => Promise<void>; signOut: () => Promise<void>; refresh: () => Promise<void>;
};
const Context = createContext<Session | null>(null);
export function useSession() {
  const session = useContext(Context);
  if (!session) throw new Error('Session context missing');
  return session;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [locale,setLocale] = useState<Locale>('ar');
  const [actor,setActor] = useState<Actor|null>(null);
  const [ready,setReady] = useState(false);
  const [offline,setOffline] = useState(false);
  async function setProfile(profile: Actor) {
    await SecureStore.setItemAsync(profileKey,JSON.stringify(profile));
    setActor(profile); setOffline(false);
  }
  async function clear(profile: Actor | null) {
    currentToken = null;
    await Promise.all([SecureStore.deleteItemAsync(tokenKey),SecureStore.deleteItemAsync(profileKey),
      profile ? clearTickets(profile.id) : Promise.resolve()]);
    setActor(null); setOffline(false);
  }
  useEffect(() => {
    void (async () => {
      const language = await SecureStore.getItemAsync('darb.locale');
      if (language === 'en') setLocale(language);
      currentToken = await getStoredToken();
      if (!currentToken) return;
      const stored = await SecureStore.getItemAsync(profileKey);
      const profile = stored ? JSON.parse(stored) as Actor : null;
      const network = await NetInfo.fetch().catch(() => null);
      if (network && networkUnavailable(network)) {
        setActor(profile);
        setOffline(true);
        return;
      }
      try { await setProfile(await api('auth/me')); }
      catch (error) {
        if (error instanceof ApiError && error.status===401) await clear(profile);
        else if (mayUseOfflineTicket(error)) { setActor(profile);setOffline(true); }
      }
    })().catch(() => setOffline(true)).finally(() => setReady(true));
  }, []);
  const reconnect = useEffectEvent(async () => {
    const token = currentToken;
    if (!ready || !token) return;
    try {
      const profile = await api<Actor>('auth/me');
      if (currentToken === token) await setProfile(profile);
    } catch (error) {
      if (currentToken !== token) return;
      if (error instanceof ApiError && error.status === 401) await clear(actor);
      else if (mayUseOfflineTicket(error)) setOffline(true);
    }
  });
  useEffect(() => {
    let connected = true;
    const cancel = NetInfo.addEventListener(state => {
      const available = !networkUnavailable(state);
      if (available && !connected) void reconnect().catch(() => undefined);
      if (!available && currentToken) setOffline(true);
      connected = available;
    });
    const appState = AppState.addEventListener('change', state => {
      if (state === 'active') void reconnect().catch(() => undefined);
    });
    return () => { cancel(); appState.remove(); };
  }, []);
  return <Context.Provider value={{
    locale, actor, ready, offline,
    changeLocale: () => { const next = locale==='ar'?'en':'ar';setLocale(next);void SecureStore.setItemAsync('darb.locale',next); },
    signIn: async (path,input) => {
      const response = await api<Credentials>(path,'POST',input);
      await SecureStore.setItemAsync(tokenKey,response.token);
      currentToken=response.token;await setProfile(response.actor);
    },
    signOut: async () => {
      try { await api('auth/logout','POST'); }
      catch (error) { if (!(error instanceof ApiError && error.status===401)) throw error; }
      await clear(actor);
    },
    refresh: async () => {
      try { await setProfile(await api('auth/me')); }
      catch (error) {
        if (error instanceof ApiError && error.status===401) await clear(actor);
        throw error;
      }
    },
  }}>{children}</Context.Provider>;
}
