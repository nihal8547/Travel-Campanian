// Type shim so `tsc` can check edge functions in CI without Deno installed. Not used at runtime.
declare namespace Deno {
  const env: { get(name: string): string | undefined };
  function serve(handler: (req: Request) => Response | Promise<Response>): void;
}
declare module 'npm:@supabase/supabase-js@2' {
  export * from '@supabase/supabase-js';
}
