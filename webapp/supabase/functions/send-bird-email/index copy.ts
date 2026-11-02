import { BirdClient } from "npm:@messagebird/sdk";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const respond = (body: object, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  if (req.method !== "POST") {
    return respond({ error: "Method not allowed" }, 405);
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return respond({ error: "Unauthorized" }, 401);
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const token = authHeader.slice(7);
    const { data: authData, error: authError } =
      await supabase.auth.getUser(token);

    if (authError || !authData.user) {
      return respond({ error: "Invalid session" }, 401);
    }

    // Limit the test email endpoint to active administrators.
    const { data: account, error: accountError } = await supabase
      .from("app_users")
      .select("role_code, is_active")
      .eq("user_id", authData.user.id)
      .single();

    if (accountError || !account?.is_active || account.role_code !== "admin") {
      return respond({ error: "Forbidden" }, 403);
    }

    const apiKey = Deno.env.get("BIRD_API_KEY");
    if (!apiKey) {
      return respond({ error: "Bird API key not configured" }, 500);
    }
    
    try {
      const response = await fetch(
        "https://us1.platform.bird.com",
        { signal: AbortSignal.timeout(10000) }
      );

      console.log("Bird connectivity status:", response.status);
    } catch (error) {
      console.error("Bird connecttivity failed:", error);
    }

    const bird = new BirdClient({
      apiKey: apiKey.trim(),
      baseUrl: "https://us1.platform.bird.com",
    });

    const msg = await bird.email.send({
      from: {
        email: "onboarding@messagebird.dev",
        name: "Bird",
      },
      to: ["onboarding@messagebord.dev"],
      subject: "Hello World",
      html: "<p>You made your <strong>first email fly</strong>. Congratulations!</p>",
    });

    return respond({ id: msg.id, status: msg.status });
  } catch (error) {
    console.error("Bird email failed:", error);
    return respond({ error: "Failed to send email" }, 500);
  }
});
