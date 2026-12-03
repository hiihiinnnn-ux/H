const defaults = {
  passenger: 'https://darb-academic-web.vercel.app',
  operator: 'https://darb-academic-operator.vercel.app',
  admin: 'https://darb-academic-admin.vercel.app',
};

function origin(value: string | undefined, fallback: string) {
  const url = URL.parse(value ?? fallback);
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.href !== `${url.origin}/`) {
    throw new Error('DARB application URLs must be HTTPS origins');
  }
  return url.origin;
}

export function applicationLinks() {
  return {
    passenger: origin(process.env.DARB_PASSENGER_ORIGIN, defaults.passenger),
    operator: origin(process.env.DARB_OPERATOR_ORIGIN, defaults.operator),
    admin: origin(process.env.DARB_ADMIN_ORIGIN, defaults.admin),
  };
}
