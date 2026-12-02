'use client';

import { useEffect, useRef, useState } from 'react';
import type { Map as MapInstance, Marker } from 'maplibre-gl';
import { type Locale, type Location } from '@darb/shared';
import { pick } from './common';
import 'maplibre-gl/dist/maplibre-gl.css';

const styleUrl = process.env.NEXT_PUBLIC_DARB_MAP_STYLE_URL;
type Point = NonNullable<Location['sample']>;

export function LocationMap({ sample, locale }: { sample: Point; locale: Locale }) {
  const container = useRef<HTMLDivElement>(null);
  const marker = useRef<Marker>(null);
  const map = useRef<MapInstance>(null);
  const latest = useRef(sample);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    latest.current = sample;
    marker.current?.setLngLat([sample.longitude,sample.latitude]);
    map.current?.setCenter([sample.longitude,sample.latitude]);
  }, [sample]);

  useEffect(() => {
    if (!styleUrl?.startsWith('https://')) return;
    let active = true;
    void import('maplibre-gl').then(({Map,Marker}) => {
      if (!active || !container.current) return;
      const { longitude,latitude } = latest.current;
      const center: [number,number] = [longitude,latitude];
      const created = new Map({container:container.current,style:styleUrl,center,zoom:13,interactive:false,
        attributionControl:{compact:true}, localIdeographFontFamily:'Tahoma, Arial, sans-serif'});
      map.current = created;
      marker.current = new Marker({color:'#D62839'}).setLngLat(center).addTo(created);
      created.on('error', () => { if (active) setFailed(true); });
      created.on('load', () => { if (active) setFailed(false); });
    }).catch(() => { if (active) setFailed(true); });
    return () => { active=false;marker.current?.remove();map.current?.remove();marker.current=null;map.current=null; };
  }, []);

  if (!styleUrl?.startsWith('https://')) return null;
  return <div className="section">
    <div className="location-map" ref={container} aria-label={pick(locale,'خريطة موقع الباص','Bus location map')} />
    {failed && <p className="muted">{pick(locale,'الخريطة غير متاحة حالياً.','The map is currently unavailable.')}</p>}
  </div>;
}
