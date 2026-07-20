import { NextRequest, NextResponse } from "next/server";
import Replicate from "replicate";

export const maxDuration = 60; // 60s timeout for Vercel serverless function

export async function POST(req: NextRequest) {
  try {
    const apiToken = process.env.REPLICATE_API_TOKEN;

    if (!apiToken) {
      return NextResponse.json(
        {
          error:
            "REPLICATE_API_TOKEN não configurada nas variáveis de ambiente da Vercel.",
        },
        { status: 500 }
      );
    }

    const { image, prompt, controlScale = 0.85 } = await req.json();

    if (!image) {
      return NextResponse.json(
        { error: "A imagem inicial (antes) é obrigatória." },
        { status: 400 }
      );
    }

    const replicate = new Replicate({ auth: apiToken });

    const positivePrompt = prompt && prompt.trim() !== ""
      ? `${prompt.trim()}, high-end luxury corporate office, architectural photography, photorealistic 8k, ultra-detailed, warm premium lighting, corporate AAA standard`
      : "High-end luxury corporate office, premium corporate real estate style, architectural photography, photorealistic 8k, ultra-detailed, warm premium lighting, sleek wooden executive desks, ergonomic mesh chairs, minimalist open space layout, glass partition meeting rooms, corporate AAA standard";

    const negativePrompt =
      "bad quality, deformed, blurry, cheap furniture, residential, bedroom, kitchen, distorted geometry, low resolution, amateur";

    // Replicate ControlNet Depth model
    const model = "jagilley/controlnet-depth2img";

    const input = {
      image: image,
      prompt: positivePrompt,
      negative_prompt: negativePrompt,
      num_inference_steps: 30,
      guidance_scale: 7.5,
      controlnet_conditioning_scale: controlScale,
      control_strength: controlScale,
    };

    const output = await replicate.run(model, { input });

    // Extract output URL
    let resultUrl: string | null = null;

    if (typeof output === "string") {
      resultUrl = output;
    } else if (Array.isArray(output) && output.length > 0) {
      resultUrl = typeof output[0] === "string" ? output[0] : (output[0] as any)?.url?.() || String(output[0]);
    } else if (output && typeof output === "object") {
      resultUrl = (output as any)?.url?.() || (output as any)?.output || (output as any)?.image;
    }

    if (!resultUrl) {
      throw new Error("A API da Replicate não retornou uma URL válida de render.");
    }

    return NextResponse.json({
      success: true,
      renderedUrl: resultUrl,
      promptUsed: positivePrompt,
    });
  } catch (error: any) {
    console.error("Erro na rota /api/staging:", error);
    return NextResponse.json(
      { error: error?.message || "Ocorreu um erro ao gerar a renderização." },
      { status: 500 }
    );
  }
}
