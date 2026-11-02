
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function respond(body: object, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

Deno.serve(async (req) => {
  // Handle browser CORS preflight
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 200,
      headers: corsHeaders,
    });
  }

  if (req.method !== "POST") {
    return respond({ error: "Method not allowed" }, 405);
  }

  try {
    // 1. Validate Supabase authentication
    const authHeader = req.headers.get("Authorization");

    if (!authHeader?.startsWith("Bearer ")) {
      return respond({ error: "Unauthorized" }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !serviceKey) {
      console.error("Supabase server configuration missing");
      return respond({ error: "Server configuration error" }, 500);
    }

    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const token = authHeader.slice(7);

    const { data: authData, error: authError } =
      await supabase.auth.getUser(token);

    if (authError || !authData.user) {
      return respond({ error: "Invalid session" }, 401);
    }

    // 2. Verify administrator permissions
    const { data: account, error: accountError } =
      await supabase
        .from("app_users")
        .select("role_code, is_active")
        .eq("user_id", authData.user.id)
        .single();

    if (
      accountError ||
      !account?.is_active ||
      account.role_code !== "admin"
    ) {
      return respond({ error: "Forbidden" }, 403);
    }

    // 3. Retrieve Bird API key securely
    const apiKey = Deno.env.get("BIRD_API_KEY")?.trim();

    if (!apiKey) {
      return respond(
        { error: "Bird API key not configured" },
        500
      );
    }

    // 4. Determine Bird API region
    let birdBaseUrl: string;

    if (apiKey.startsWith("bk_us1_")) {
      birdBaseUrl = "https://us1.platform.bird.com";
    } else if (apiKey.startsWith("bk_eu1_")) {
      birdBaseUrl = "https://eu1.platform.bird.com";
    } else {
      console.error("Unrecognized Bird API key region");
      return respond(
        { error: "Unsupported Bird API key format" },
        500
      );
    }

    // 5. Prepare a sandbox test email
    const emailPayload = {
      from: {
        email: "onboarding@messagebird.dev",
        name: "Sygkro",
      },
      to: ["josean.kael@gmail.com"],
      subject: "Sygkro Email Integration Test",
      html:
        "<h2>Sygkro Email Test</h2>" +
        "<p>Supabase successfully contacted Bird's Email API.</p>",
    };

    // 6. Send email directly using Bird REST API
    let birdResponse: Response;

    try {
      birdResponse = await fetch(
        `${birdBaseUrl}/v1/email/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
            "Idempotency-Key": "sygkro-real-email-test-001",
          },
          body: JSON.stringify(emailPayload),
          signal: AbortSignal.timeout(15000),
        }
      );
    } catch (error) {
      console.error("Bird network error:", error);

      return respond(
        {
          error: "Unable to connect to Bird Email API",
          type: "network_error",
        },
        502
      );
    }

    // 7. Read Bird response
    const responseText = await birdResponse.text();

    let birdData: Record<string, unknown>;

    try {
      birdData = JSON.parse(responseText);
    } catch {
      birdData = { rawResponse: responseText.slice(0, 500) };
    }

    if (!birdResponse.ok) {
      console.error("Bird API failed:", {
        status: birdResponse.status,
        body: birdData,
      });

      return respond(
        {
          error: "Bird rejected the email request",
          birdStatus: birdResponse.status,
          details: birdData,
        },
        502
      );
    }

    // 8. Return successful result
    console.log("Bird email request accepted:", {
      messageId: birdData.id,
      status: birdData.status,
    });

    return respond({
      success: true,
      id: birdData.id,
      status: birdData.status,
      birdHttpStatus: birdResponse.status,
    });
  } catch (error) {
    console.error("Unexpected email function error:", error);

    return respond(
      { error: "Unexpected server error" },
      500
    );
  }
});
