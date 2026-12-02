import { proxy } from '@darb/ui-web/proxy';
type Context = { params: Promise<{ path: string[] }> };
const handle = async (request: Request, context: Context) => proxy(request, (await context.params).path, 'operator');
export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
