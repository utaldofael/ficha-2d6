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
  // Nota: banco PostgreSQL e Supabase Auth são etapas distintas (não há transação distribuída única).
  // A ordem abaixo garante que, se o Auth falhar após o banco, o usuário ainda consegue repetir a operação
  // de forma idempotente para concluir a exclusão pendente sem deixar registros órfãos.
  const adminClient = createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const userId = authenticatedUser.id;

  // Passo A: Exclui sheets e profiles em uma única transação SQL (RPC restrita a service_role).
  const { error: dataDeleteError } = await adminClient.rpc("delete_user_account_data", {
    p_user_id: userId,
  });

  if (dataDeleteError) {
    return jsonResponse(
      {
        code: "DELETE_DATA_FAILED",
        error: "Falha ao excluir os dados da conta no banco de dados. Sua conta continua ativa.",
      },
      500
    );
  }

  // Passo B: Exclui o usuário no Supabase Auth.
  // Se falhar, a conta ainda existe no Auth para que uma nova tentativa conclua a exclusão de forma idempotente.
  const { error: deleteUserError } = await adminClient.auth.admin.deleteUser(userId);
  if (deleteUserError) {
    return jsonResponse(
      {
        code: "DELETE_ACCOUNT_FAILED",
        error:
          "Os dados da ficha foram removidos do banco, mas houve falha ao encerrar o usuário na autenticação. Tente novamente para concluir a exclusão.",
      },
      500
    );
  }

  return jsonResponse({ deleted: true }, 200);
});
