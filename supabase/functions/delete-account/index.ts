import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ code: "METHOD_NOT_ALLOWED", error: "Método não permitido." }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const supabaseServiceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceRoleKey) {
    return jsonResponse(
      { code: "SERVER_MISCONFIGURED", error: "Configuração do servidor incompleta." },
      500
    );
  }

  // 1. Extrai e valida o JWT do usuário autenticado (nunca aceita user_id do body)
  const authHeader = req.headers.get("Authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    return jsonResponse({ code: "UNAUTHORIZED", error: "Sessão inválida ou ausente." }, 401);
  }

  let body: { confirmation?: unknown; password?: unknown };
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ code: "INVALID_BODY", error: "Requisição inválida." }, 400);
  }

  const confirmation = typeof body.confirmation === "string" ? body.confirmation.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (confirmation !== "EXCLUIR") {
    return jsonResponse(
      { code: "INVALID_CONFIRMATION", error: "Digite EXCLUIR para confirmar a exclusão." },
      400
    );
  }

  if (!password) {
    return jsonResponse(
      { code: "PASSWORD_REQUIRED", error: "Informe sua senha atual." },
      400
    );
  }

  const authClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userError } = await authClient.auth.getUser(token);
  if (userError || !userData?.user) {
    return jsonResponse(
      { code: "UNAUTHORIZED", error: "Não foi possível validar sua sessão. Faça login novamente." },
      401
    );
  }

  const authenticatedUser = userData.user;
  if (!authenticatedUser.email) {
    return jsonResponse(
      { code: "REAUTH_FAILED", error: "Não foi possível reautenticar esta conta com segurança." },
      400
    );
  }

  // 2. Reautenticação segura validando a senha atual da própria conta
  const verifyClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: reauthData, error: reauthError } = await verifyClient.auth.signInWithPassword({
    email: authenticatedUser.email,
    password,
  });

  if (reauthError || !reauthData?.user || reauthData.user.id !== authenticatedUser.id) {
    const msg = String(reauthError?.message || "").toLowerCase();
    if (msg.includes("invalid login credentials")) {
      return jsonResponse({ code: "INVALID_PASSWORD", error: "Senha atual incorreta." }, 401);
    }
    return jsonResponse(
      { code: "REAUTH_FAILED", error: "Falha ao confirmar sua senha atual. Tente novamente." },
      401
    );
  }

  // 3. Exclusão administrativa dos dados vinculados exclusivamente ao usuário autenticado
  const adminClient = createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const userId = authenticatedUser.id;

  const { error: sheetsError } = await adminClient
    .from("sheets")
    .delete()
    .eq("user_id", userId);

  if (sheetsError) {
    return jsonResponse(
      { code: "DELETE_SHEETS_FAILED", error: "Falha ao excluir as fichas da conta." },
      500
    );
  }

  const { error: profileError } = await adminClient
    .from("profiles")
    .delete()
    .eq("id", userId);

  if (profileError) {
    return jsonResponse(
      { code: "DELETE_PROFILE_FAILED", error: "Falha ao excluir o perfil da conta." },
      500
    );
  }

  const { error: deleteUserError } = await adminClient.auth.admin.deleteUser(userId);
  if (deleteUserError) {
    return jsonResponse(
      { code: "DELETE_ACCOUNT_FAILED", error: "Falha ao excluir o usuário da autenticação." },
      500
    );
  }

  return jsonResponse({ deleted: true }, 200);
});
