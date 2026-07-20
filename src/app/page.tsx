"use client";

import { useState, useRef, useEffect } from "react";
import {
  Upload,
  Sparkles,
  Sliders,
  Maximize2,
  Download,
  Image as ImageIcon,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Layers,
  ArrowRightLeft
} from "lucide-react";

interface RenderHistoryItem {
  id: string;
  before: string;
  after: string;
  prompt: string;
  date: string;
}

const PRESETS = [
  {
    label: "🏢 Escritório Corporativo AAA",
    prompt: "Piso vinílico amadeirado tom carvalho claro, estações de trabalho modernas com cadeiras ergonômicas Herman Miller, divisórias de vidro temperado acústico com caixilho preto fosco, forro de gesso com fita LED embutida, plantas decorativas e iluminação natural.",
  },
  {
    label: "👔 Sala de Reunião Executiva",
    prompt: "Mesa de reunião em madeira nobre nogueira para 12 lugares, cadeiras de couro executivas pretas, painel ripado em madeira com iluminação quente indireta, TV de 85 polegadas para videoconferência e teto acústico.",
  },
  {
    label: "✨ Recepção & Lounge de Luxo",
    prompt: "Recepção corporativa de luxo com balcão imponente em mármore Calacatta iluminado, logo decorativo na parede de destaque, poltronas de design em couro caramelo, iluminação pendente dourada e piso de porcelanato grande formato.",
  },
  {
    label: "🛋️ Open Space Colaborativo",
    prompt: "Layout aberto moderno e colaborativo, cabines acústicas para chamadas privadas, sofás modulares em tom verde musgo, piso elevado com carpete corporativo cinza grafite e luminárias pendentes industriais.",
  },
];

export default function Home() {
  const [beforeImage, setBeforeImage] = useState<string | null>(null);
  const [renderedImage, setRenderedImage] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<string>("");
  const [controlScale, setControlScale] = useState<number>(0.85);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [sliderPos, setSliderPos] = useState<number>(50);
  const [history, setHistory] = useState<RenderHistoryItem[]>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const sliderRef = useRef<HTMLDivElement>(null);
  const isDraggingRef = useRef<boolean>(false);

  // Handle Image Upload
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (!file.type.startsWith("image/")) {
        setError("Por favor, selecione um arquivo de imagem válido (.jpg ou .png)");
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        setBeforeImage(reader.result as string);
        setRenderedImage(null); // Reset previous render
        setError(null);
      };
      reader.readAsDataURL(file);
    }
  };

  // Generate Staging
  const handleGenerate = async () => {
    if (!beforeImage) {
      setError("Por favor, selecione ou envie a foto do imóvel atual.");
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/staging", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          image: beforeImage,
          prompt,
          controlScale,
        }),
      });

      const data = await res.json();

      if (!res.ok || data.error) {
        throw new Error(data.error || "Falha ao gerar o render.");
      }

      setRenderedImage(data.renderedUrl);

      // Add to history
      const newItem: RenderHistoryItem = {
        id: Date.now().toString(),
        before: beforeImage,
        after: data.renderedUrl,
        prompt: prompt || "Corporativo AAA",
        date: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
      };
      setHistory((prev) => [newItem, ...prev]);
    } catch (err: any) {
      setError(err.message || "Erro desconhecido ao comunicar com a IA.");
    } finally {
      setIsLoading(false);
    }
  };

  // Comparison Slider Drag Logic
  const handleSliderMove = (clientX: number) => {
    if (!sliderRef.current) return;
    const rect = sliderRef.current.getBoundingClientRect();
    const x = clientX - rect.left;
    const percentage = Math.max(0, Math.min(100, (x / rect.width) * 100));
    setSliderPos(percentage);
  };

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (isDraggingRef.current) handleSliderMove(e.clientX);
    };
    const onTouchMove = (e: TouchEvent) => {
      if (isDraggingRef.current && e.touches[0]) handleSliderMove(e.touches[0].clientX);
    };
    const onMouseUp = () => {
      isDraggingRef.current = false;
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("touchmove", onTouchMove);
    window.addEventListener("mouseup", onMouseUp);
    window.addEventListener("touchend", onMouseUp);

    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("mouseup", onMouseUp);
      window.removeEventListener("touchend", onMouseUp);
    };
  }, []);

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      {/* Header */}
      <header className="app-header">
        <a href="#" className="brand-logo">
          <div className="logo-badge">A</div>
          <div>
            <div className="brand-name">Archlabs Engine</div>
            <div className="brand-tag">Virtual Staging & Tour AI</div>
          </div>
        </a>
        <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
          <span style={{ fontSize: "0.8rem", color: "var(--text-muted)", display: "flex", alignItems: "center", gap: "6px" }}>
            <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#10b981" }}></span>
            Vercel Ready
          </span>
        </div>
      </header>

      {/* Main Container */}
      <main className="main-container">
        {/* Left Column: Control Panel */}
        <aside className="control-panel">
          <div className="section-title">
            <Sparkles size={20} color="var(--accent-gold)" />
            1. Foto Atual do Imóvel (Antes)
          </div>

          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept="image/*"
            style={{ display: "none" }}
          />

          <div
            className="upload-dropzone"
            onClick={() => fileInputRef.current?.click()}
          >
            {beforeImage ? (
              <img src={beforeImage} alt="Foto Antes" className="preview-thumbnail" />
            ) : (
              <div style={{ padding: "20px 0", display: "flex", flexDirection: "column", alignItems: "center", gap: "12px" }}>
                <Upload size={32} color="var(--accent-gold)" />
                <div>
                  <strong style={{ color: "#fff", fontSize: "0.95rem" }}>Clique para enviar a foto</strong>
                  <p style={{ fontSize: "0.8rem", color: "var(--text-muted)", marginTop: "4px" }}>
                    Imagens de lajes brutas, salas vazias (.jpg, .png)
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="section-title" style={{ marginTop: "8px" }}>
            <Sliders size={20} color="var(--accent-gold)" />
            2. O que você quer mudar na reforma?
          </div>

          <div className="form-group">
            <label className="label-text">Prompt / Detalhes da Reforma:</label>
            <textarea
              className="text-area"
              placeholder="Descreva o piso, iluminação, forro de gesso, divisórias de vidro, móveis de diretoria..."
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />
          </div>

          {/* Presets */}
          <div className="form-group">
            <label className="label-text">Sugestões de Estilo Prontas:</label>
            <div className="presets-grid">
              {PRESETS.map((p, idx) => (
                <button
                  key={idx}
                  className="preset-chip"
                  onClick={() => setPrompt(p.prompt)}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* ControlNet Scale Slider */}
          <div className="form-group" style={{ marginTop: "4px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <label className="label-text">Fidelidade Geométrica (ControlNet):</label>
              <strong style={{ fontSize: "0.85rem", color: "var(--accent-gold)" }}>
                {Math.round(controlScale * 100)}%
              </strong>
            </div>
            <input
              type="range"
              min="0.5"
              max="1.0"
              step="0.05"
              value={controlScale}
              onChange={(e) => setControlScale(parseFloat(e.target.value))}
              style={{ accentColor: "var(--accent-gold)", cursor: "pointer" }}
            />
            <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
              Preserva colunas, janelas e estrutura real do imóvel intactas.
            </span>
          </div>

          {error && (
            <div style={{ background: "rgba(239, 68, 68, 0.1)", border: "1px solid #ef4444", borderRadius: "8px", padding: "12px", display: "flex", gap: "10px", alignItems: "center", color: "#f87171", fontSize: "0.85rem" }}>
              <AlertCircle size={18} style={{ flexShrink: 0 }} />
              {error}
            </div>
          )}

          <button
            className="btn-primary"
            onClick={handleGenerate}
            disabled={isLoading || !beforeImage}
          >
            {isLoading ? (
              <>
                <Loader2 size={20} className="animate-spin" />
                Gerando Staging com IA...
              </>
            ) : (
              <>
                <Sparkles size={20} />
                Gerar Reforma (Virtual Staging)
              </>
            )}
          </button>
        </aside>

        {/* Right Column: Interactive Canvas & Tour */}
        <section className="stage-area">
          <div className="comparison-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
              <div className="section-title">
                <ArrowRightLeft size={20} color="var(--accent-gold)" />
                Comparador Interativo (Antes & Depois)
              </div>
              {renderedImage && (
                <a
                  href={renderedImage}
                  target="_blank"
                  download="render-archlabs.jpg"
                  style={{ color: "var(--accent-gold)", fontSize: "0.85rem", display: "flex", alignItems: "center", gap: "6px", textDecoration: "none", fontWeight: 600 }}
                >
                  <Download size={16} />
                  Baixar Render HD
                </a>
              )}
            </div>

            <div
              ref={sliderRef}
              className="comparison-wrapper"
              onMouseDown={(e) => {
                isDraggingRef.current = true;
                handleSliderMove(e.clientX);
              }}
              onTouchStart={(e) => {
                isDraggingRef.current = true;
                if (e.touches[0]) handleSliderMove(e.touches[0].clientX);
              }}
            >
              {beforeImage ? (
                <>
                  {/* Layer Before */}
                  <img src={beforeImage} alt="Antes" className="comparison-image" />
                  <span className="tag-label tag-before">ANTES</span>

                  {/* Layer After (Clipped) */}
                  {renderedImage ? (
                    <>
                      <div
                        className="comparison-image clipped-image"
                        style={{ "--clip-right": `${100 - sliderPos}%` } as React.CSSProperties}
                      >
                        <img src={renderedImage} alt="Depois" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                        <span className="tag-label tag-after">DEPOIS (IA)</span>
                      </div>

                      {/* Slider Handle Bar */}
                      <div
                        className="slider-bar"
                        style={{ "--slider-pos": `${sliderPos}%` } as React.CSSProperties}
                      >
                        <div className="slider-handle-button">↔</div>
                      </div>
                    </>
                  ) : (
                    <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.6)", backdropFilter: "blur(4px)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "12px", padding: "20px", textAlign: "center" }}>
                      {isLoading ? (
                        <>
                          <Loader2 size={40} color="var(--accent-gold)" className="animate-spin" />
                          <strong style={{ fontSize: "1.1rem" }}>A IA está reformando sua sala...</strong>
                          <p style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>Processando ControlNet Depth e gerando texturas AAA</p>
                        </>
                      ) : (
                        <>
                          <Layers size={40} color="var(--text-muted)" />
                          <strong style={{ fontSize: "1.1rem" }}>Pronto para renderizar</strong>
                          <p style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>Clique no botão "Gerar Reforma" à esquerda para ver a simulação.</p>
                        </>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "12px", color: "var(--text-muted)" }}>
                  <ImageIcon size={48} />
                  <p>Envie uma foto do imóvel no painel à esquerda para começar.</p>
                </div>
              )}
            </div>
          </div>

          {/* Tour Virtual Gallery */}
          {history.length > 0 && (
            <div className="gallery-section">
              <div className="section-title">
                <Layers size={20} color="var(--accent-gold)" />
                Tour Virtual & Histórico de Ambientes ({history.length})
              </div>
              <div className="gallery-grid">
                {history.map((item) => (
                  <img
                    key={item.id}
                    src={item.after}
                    alt={item.prompt}
                    className="gallery-thumb"
                    onClick={() => {
                      setBeforeImage(item.before);
                      setRenderedImage(item.after);
                      setPrompt(item.prompt);
                    }}
                  />
                ))}
              </div>
            </div>
          )}
        </section>
      </main>

      {/* Footer */}
      <footer className="app-footer">
        Archlabs Engine &copy; 2026 — Plataforma de Automação de Virtual Staging para o Mercado Imobiliário
      </footer>
    </div>
  );
}
