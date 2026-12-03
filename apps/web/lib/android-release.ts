export function approvedAndroidRelease(value: string | undefined) {
  if (!value) return null;
  try {
    const { url, version, sha256, signingSha256 } = JSON.parse(value);
    const artifact = new URL(url);
    if (typeof version !== 'string' || !/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(version) ||
        typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(sha256) ||
        typeof signingSha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(signingSha256) ||
        artifact.origin !== 'https://github.com' || artifact.username || artifact.password ||
        artifact.search || artifact.hash ||
        !/^\/hiihiinnnn-ux\/H\/releases\/download\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+\.apk$/.test(artifact.pathname)) return null;
    return { url: artifact.href, version, sha256: sha256.toLowerCase(), signingSha256: signingSha256.toLowerCase() };
  } catch { return null; }
}
