import React, { useEffect, useState } from "react";
import { Navbar } from "../components/landing-redesign/layout/Navbar";
import { Hero } from "../components/landing-redesign/sections/Hero";
import { Features } from "../components/landing-redesign/sections/Features";
import { ConversationDemo } from "../components/landing-redesign/sections/ConversationDemo";
import { MobileStatsSection } from "../components/landing-redesign/sections/MobileStatsSection";
import { GridCards } from "../components/landing-redesign/sections/GridCards";
import { Testimonials } from "../components/landing-redesign/sections/Testimonials";
import { Pricing } from "../components/landing-redesign/sections/Pricing";
import { FAQ } from "../components/landing-redesign/sections/FAQ";
import { Footer } from "../components/landing-redesign/layout/Footer";
import { SocialShare } from "../components/landing-redesign/shared/SocialShare";
import PixelBlast from "../components/landing-redesign/shared/PixelBlast";
import LightRays from "../components/landing-redesign/shared/LightRays";
import MouseGlow from "../components/landing-redesign/shared/MouseGlow";
import { Helmet } from "react-helmet-async";
import { m } from "framer-motion";
import { Link } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import api from "../services/api";

const Landing = () => {
  const { user } = useAuth();
  const [plans, setPlans] = useState([]);

  useEffect(() => {
    window.scrollTo(0, 0);
    
    // Fetch plans from backend
    const fetchPlans = async () => {
      try {
        const response = await api.get('/plans');
        // Handle different possible response structures
        const data = response.data;
        let plansData = [];
        
        if (data?.plans && Array.isArray(data.plans)) {
          plansData = data.plans;
        } else if (Array.isArray(data)) {
          plansData = data;
        }

        if (plansData.length > 0) {
          // Double check formatting for frontend
          const sanitizedPlans = plansData.map(p => ({
            ...p,
            // Ensure id is present for registration links
            id: p.id || p.name?.toLowerCase().replace(/\s+/g, '_') || 'free'
          }));
          setPlans(sanitizedPlans);
        }
      } catch (error) {
        console.error("Erreur lors de la récupération des plans:", error);
      }
    };

    fetchPlans();
  }, []);

  return (
    <div className="relative min-h-screen bg-black text-white selection:bg-amber-500/30 selection:text-amber-200">
      <Helmet>
        <title>SEVEN-T | Automatisation WhatsApp Intelligente & Ventes IA</title>
        <meta name="description" content="Vendez plus sur WhatsApp même quand vous dormez. L'IA SEVEN-T gère vos messages, vos stocks et vos statuts automatiquement pour booster votre ROI." />
        <link rel="canonical" href="https://mysevent.app/" />

        {/* Open Graph / Facebook */}
        <meta property="og:type" content="website" />
        <meta property="og:url" content="https://mysevent.app/" />
        <meta property="og:title" content="SEVEN-T | Automatisation WhatsApp Intelligente & Ventes IA" />
        <meta property="og:description" content="Vendez plus sur WhatsApp même quand vous dormez. L'IA SEVEN-T gère vos messages, vos stocks et vos statuts automatiquement." />
        <meta property="og:image" content="https://mysevent.app/og-image.png" />

        {/* Twitter */}
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:url" content="https://mysevent.app/" />
        <meta name="twitter:title" content="SEVEN-T | Automatisation WhatsApp Intelligente & Ventes IA" />
        <meta name="twitter:description" content="Vendez plus sur WhatsApp même quand vous dormez. L'IA SEVEN-T gère vos messages, vos stocks et vos statuts automatiquement." />
        <meta name="twitter:image" content="https://mysevent.app/og-image.png" />

        {/* Structured Data */}
        <script type="application/ld+json">
          {JSON.stringify({
            "@context": "https://schema.org",
            "@type": "SoftwareApplication",
            "name": "SEVEN-T",
            "operatingSystem": "Web",
            "applicationCategory": "BusinessApplication",
            "description": "Plateforme d'automatisation WhatsApp avec IA pour les entreprises en Afrique. Gérez vos leads, automatisez vos ventes et fidélisez vos clients.",
            "offers": [
              {
                "@type": "Offer",
                "name": "Plan Starter",
                "price": "10000",
                "priceCurrency": "XOF"
              },
              {
                "@type": "Offer",
                "name": "Plan Pro",
                "price": "25000",
                "priceCurrency": "XOF"
              }
            ],
            "aggregateRating": {
              "@type": "AggregateRating",
              "ratingValue": "4.9",
              "ratingCount": "150",
              "bestRating": "5",
              "worstRating": "1"
            },
            "featureList": [
              "Automatisation WhatsApp IA",
              "CRM Intégré",
              "Gestion de catalogue",
              "Relances intelligentes",
              "Tableaux de bord analytiques"
            ]
          })}
        </script>
      </Helmet>

      {/* Global PixelBlast & LightRays Background */}
      <div className="fixed inset-0 z-0 pointer-events-none opacity-[0.75]">
        <LightRays
          raysOrigin="top-center"
          raysColor="#f59e0b"
          raysSpeed={1}
          lightSpread={0.5}
          rayLength={3}
          pulsating={false}
          fadeDistance={1}
          saturation={1}
          followMouse
          mouseInfluence={0.1}
          noiseAmount={0}
          distortion={0}
        />
      </div>
      <div className="fixed inset-0 z-0 pointer-events-none opacity-[0.75]">
        <PixelBlast
          variant="square"
          pixelSize={2}
          color="#f59e0b"
          patternScale={1.5}
          patternDensity={0.4}
          enableRipples={true}
          rippleSpeed={0.4}
          rippleThickness={0.15}
          rippleIntensityScale={0.6}
          speed={0.02}
          transparent
          edgeFade={0.4}
        />
      </div>

      {/* Background Component (Custom Mesh/Glow) */}
      <div 
         className="fixed inset-0 z-0 pointer-events-none opacity-30 mix-blend-screen" 
         style={{ 
           backgroundImage: `
             radial-gradient(circle at 10% 10%, rgba(245, 158, 11, 0.1) 0%, transparent 40%),
             radial-gradient(circle at 90% 90%, rgba(245, 158, 11, 0.1) 0%, transparent 40%),
             linear-gradient(to right, rgba(255, 255, 255, 0.03) 1px, transparent 1px),
             linear-gradient(to bottom, rgba(255, 255, 255, 0.03) 1px, transparent 1px)
           `,
           backgroundSize: "100% 100%, 100% 100%, 60px 60px, 60px 60px"
         }} 
      />

      {/* Progressive Blur Top */}
      <div className="gradient-blur">
        <div />
        <div />
        <div />
        <div />
        <div />
        <div />
      </div>

      {/* Main Content Container */}
      <div className="relative z-10 mx-auto max-w-7xl border-x border-white/5 bg-transparent min-h-screen flex flex-col">
        {/* Subtle Side Gutter Accents */}
        <div className="absolute inset-y-0 -left-px w-px bg-gradient-to-b from-transparent via-amber-500/20 to-transparent" />
        <div className="absolute inset-y-0 -right-px w-px bg-gradient-to-b from-transparent via-amber-500/20 to-transparent" />
        <Navbar />
        
        <main>
          <Hero />
          
          <div className="relative">
             {/* Subtle gradient divider */}
             <div className="absolute top-0 left-1/2 -translate-x-1/2 w-1/2 h-px bg-gradient-to-r from-transparent via-amber-500/20 to-transparent" />
             <Features />
          </div>

          <ConversationDemo />
          
          <MobileStatsSection />

          <GridCards />
          
          <div className="relative bg-zinc-950/20 py-20">
             <div className="absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-white/5 to-transparent" />
             <Testimonials />
             <div className="absolute bottom-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-white/5 to-transparent" />
          </div>

          <Pricing plans={plans} />

          <FAQ />

          <SocialShare />
          
          {/* Final CTA */}
          <section className="py-32 px-6 text-center relative overflow-hidden">
             <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-amber-500/10 blur-[120px] rounded-full pointer-events-none -z-10" />
             <m.div
               initial={{ opacity: 0, y: 20 }}
               whileInView={{ opacity: 1, y: 0 }}
               viewport={{ once: true }}
               className="max-w-3xl mx-auto space-y-8"
             >
                <h2 className="text-4xl md:text-6xl font-medium tracking-tight">Prêt à transformer votre <span className="text-amber-500">WhatsApp</span> ?</h2>
                <p className="text-xl text-zinc-400 font-manrope font-medium leading-relaxed">
                   Rejoignez les entreprises qui automatisent déjà leur succès avec SEVEN T.
                </p>
                <div className="pt-4 flex flex-col sm:flex-row items-center justify-center gap-6">
                   <Link to={user ? "/dashboard" : "/register"} className="w-full sm:w-auto">
                     <button className="w-full sm:w-auto bg-amber-500 text-black px-12 py-5 rounded-full font-bold text-sm uppercase tracking-widest hover:bg-amber-400 transition-all hover:scale-105 active:scale-95 shadow-[0_20px_40px_-10px_rgba(245,158,11,0.3)]">
                        {user ? "Accéder au tableau de bord" : "Commencer l'essai gratuit"}
                     </button>
                   </Link>
                   <button className="text-zinc-400 hover:text-white transition-colors text-sm font-bold uppercase tracking-widest">
                      Contacter un expert
                   </button>
                </div>
             </m.div>
          </section>
        </main>

        <Footer />
      </div>

      {/* Global CSS for font and smooth scroll */}
      <style dangerouslySetInnerHTML={{ __html: `
        html {
          scroll-behavior: smooth;
        }
        body {
          background-color: black;
          overflow-x: hidden;
        }
        .font-manrope {
          font-family: 'Manrope', sans-serif;
        }
      `}} />
    </div>
  );
};

export default Landing;
