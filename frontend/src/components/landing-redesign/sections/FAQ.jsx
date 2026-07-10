import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Plus, Minus, HelpCircle, ArrowRight } from "lucide-react";
import { cn } from "../../../utils/cn";
import { Helmet } from "react-helmet-async";
import { Link } from "react-router-dom";

const faqs = [
  {
    question: "Qu'est-ce que SEVEN-T ?",
    answer: "SEVEN-T est une plateforme SaaS d'automatisation WhatsApp boostée par l'Intelligence Artificielle (Gemini/GPT-4). Elle permet aux entreprises d'automatiser leur service client, de qualifier des leads et de gérer des ventes directement sur WhatsApp."
  },
  {
    question: "Est-ce que SEVEN-T fonctionne en Afrique ?",
    answer: "Oui, SEVEN-T est spécialement conçu pour le marché africain, avec un support pour les numéros locaux et des intégrations adaptées aux besoins des entreprises au Sénégal, en Côte d'Ivoire, au Cameroun, et plus encore."
  },
  {
    question: "Ai-je besoin de connaissances techniques ?",
    answer: "Non. SEVEN-T est conçu pour être utilisé par tous. Notre interface intuitive vous permet de configurer vos agents IA et vos tunnels de vente sans écrire une seule ligne de code."
  },
  {
    question: "Quels modèles d'IA utilisez-vous ?",
    answer: "Nous utilisons les modèles les plus performants du marché, notamment Google Gemini 1.5 (Flash/Pro) et OpenAI GPT-4o, garantissant des réponses précises et naturelles."
  },
  {
    question: "Puis-je connecter plusieurs numéros WhatsApp ?",
    answer: "Absolument. Selon votre plan, vous pouvez connecter un ou plusieurs numéros WhatsApp et assigner des agents IA différents à chacun d'eux."
  }
];

const FAQItem = ({ faq, index }) => {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div
      className={cn(
        "border-b border-white/5 last:border-0 transition-all duration-300",
        isOpen ? "bg-white/[0.02]" : "hover:bg-white/[0.01]"
      )}
    >
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full py-6 flex items-center justify-between text-left px-4 group"
      >
        <span className="text-lg font-medium text-zinc-200 group-hover:text-white transition-colors">
          {faq.question}
        </span>
        <div className={cn(
          "w-8 h-8 rounded-full border border-white/10 flex items-center justify-center transition-all duration-300",
          isOpen ? "bg-amber-500 border-amber-500 text-black rotate-180" : "text-zinc-500"
        )}>
          {isOpen ? <Minus className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
        </div>
      </button>
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease: "easeInOut" }}
            className="overflow-hidden"
          >
            <div className="pb-6 px-4 text-zinc-400 leading-relaxed max-w-3xl">
              {faq.answer}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export const FAQ = () => {
  return (
    <section id="faq" className="py-32 px-6 relative bg-black">
      <Helmet>
        {/* Schema.org FAQPage */}
        <script type="application/ld+json">
          {JSON.stringify({
            "@context": "https://schema.org",
            "@type": "FAQPage",
            "mainEntity": faqs.map(faq => ({
              "@type": "Question",
              "name": faq.question,
              "acceptedAnswer": {
                "@type": "Answer",
                "text": faq.answer
              }
            }))
          })}
        </script>
      </Helmet>
      {/* Background decoration */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full h-full bg-[radial-gradient(circle_at_center,rgba(245,158,11,0.03)_0%,transparent_70%)] pointer-events-none" />

      <div className="max-w-4xl mx-auto relative z-10">
        <div className="text-center mb-16 space-y-4">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            whileInView={{ opacity: 1, y: 0 }}
            className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-500 text-[10px] font-bold uppercase tracking-[0.2em]"
          >
            <HelpCircle className="w-3 h-3" /> FAQ
          </motion.div>
          <h2 className="text-4xl md:text-6xl font-medium tracking-tight text-white">
            Questions <span className="text-amber-500">Fréquentes</span>
          </h2>
          <p className="text-zinc-400 text-lg">
            Tout ce que vous devez savoir sur SEVEN-T et l'automatisation WhatsApp.
          </p>
        </div>

        <div className="border border-white/5 rounded-3xl bg-zinc-950/50 backdrop-blur-sm overflow-hidden">
          {faqs.map((faq, index) => (
            <FAQItem key={index} faq={faq} index={index} />
          ))}
        </div>

        {/* Internal Link to Pricing */}
        <div className="mt-12 text-center">
          <p className="text-zinc-500 text-sm mb-4">Vous avez d'autres questions ?</p>
          <Link
            to="/pricing"
            className="inline-flex items-center gap-2 text-amber-500 hover:text-amber-400 font-medium transition-colors group"
          >
            Consulter nos tarifs et forfaits
            <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
          </Link>
        </div>
      </div>
    </section>
  );
};
