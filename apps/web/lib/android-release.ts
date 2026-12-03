export function approvedAndroidRelease(value: string | undefined) {
  if (!value) return null;
  try {
    const { url, applicationId, version, sha256, signingSha256, screenshots } = JSON.parse(value);
    const artifact = new URL(url);
    if (applicationId !== 'com.darb.transport' ||
        typeof version !== 'string' || !/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(version) ||
        typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(sha256) ||
        typeof signingSha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(signingSha256) ||
        artifact.origin !== 'https://expo.dev' || artifact.username || artifact.password ||
        artifact.search || artifact.hash ||
        !/^\/artifacts\/eas\/[A-Za-z0-9_-]+\.apk$/.test(artifact.pathname)) return null;
    const previews = Object.fromEntries((['ar', 'en'] as const).flatMap(locale => {
      const expected = `/android-screenshots/${version}-${locale}.webp`;
      return screenshots?.[locale] === expected ? [[locale, expected]] : [];
    }));
    return { url: artifact.href, applicationId, version, sha256: sha256.toLowerCase(), signingSha256: signingSha256.toLowerCase(),
      ...(Object.keys(previews).length ? { screenshots: previews } : {}) };
  } catch { return null; }
}
