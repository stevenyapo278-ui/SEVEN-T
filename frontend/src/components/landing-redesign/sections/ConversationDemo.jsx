import React, { useState } from "react";
import { motion } from "framer-motion";
import WhatsAppSimulator from "../shared/WhatsAppSimulator";
import { IPhone17ProMax } from "../shared/IPhone17ProMax";
import { Zap, Users, ArrowRight, Mail, Phone, Building2, User, Send, CheckCircle2 } from "lucide-react";
import api from "../../../services/api";
import toast from "react-hot-toast";

export const ConversationDemo = () => {
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    phone: "",
    company: "",
    message: ""
  });
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name || !formData.email) {
      toast.error("Le nom et l'adresse email sont requis.");
      return;
    }
    setLoading(true);
    try {
      const { data } = await api.post("/demo-requests", formData);
      if (data?.success) {
        toast.success("Votre demande de démo a été enregistrée avec succès !");
        setSubmitted(true);
        setFormData({ name: "", email: "", phone: "", company: "", message: "" });
      }
    } catch (error) {
      const errMsg = error.response?.data?.error || "Une erreur est survenue lors de l'envoi.";
      toast.error(errMsg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <section id="demo" className="relative py-24 md:py-32 overflow-hidden bg-transparent">
      {/* Background Decor */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full h-full pointer-events-none overflow-hidden">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[150%] h-[150%] bg-[radial-gradient(circle_at_center,rgba(245,158,11,0.03)_0%,transparent_70%)]" />
      </div>

      <div className="max-w-7xl mx-auto px-6 relative z-10">
        
        {/* Header / Intro */}
        <div className="text-center max-w-3xl mx-auto mb-16 md:mb-20 space-y-6">
          <motion.div 
            initial={{ opacity: 0, y: -10 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="inline-flex items-center gap-2.5 px-4 py-1.5 rounded-full bg-amber-500/10 border border-amber-500/20 shadow-inner"
          >
            <div className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
            <span className="text-[10px] md:text-[11px] font-bold text-amber-500 uppercase tracking-widest">
              Démonstration & Inscription
            </span>
          </motion.div>
          
          <motion.h2 
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="text-4xl md:text-5xl lg:text-6xl font-medium tracking-tight leading-[1.1] text-white"
          >
            Votre IA vend, <span className="text-amber-500 italic">pendant que vous dormez.</span>
          </motion.h2>

          <motion.p 
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.1 }}
            className="text-base md:text-lg text-zinc-400 leading-relaxed font-manrope"
          >
            Testez la réactivité de notre IA dans le simulateur mobile à gauche, et planifiez une démonstration personnalisée pour votre entreprise avec le formulaire à droite.
          </motion.p>
        </div>

        <div className="grid lg:grid-cols-12 gap-12 lg:gap-16 items-center">
          
          {/* Simulator Column (Left) */}
          <div className="lg:col-span-6 flex flex-col items-center justify-center relative scale-90 sm:scale-95 md:scale-100 origin-center">
            <IPhone17ProMax>
              <WhatsAppSimulator />
            </IPhone17ProMax>
            
            {/* Floating Badge 1 */}
            <div className="absolute inset-0 pointer-events-none">
              <motion.div 
                animate={{ y: [0, -8, 0] }}
                transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
                className="absolute -right-4 top-20 bg-black/85 backdrop-blur-xl border border-white/10 p-4 rounded-2xl shadow-2xl z-30 hidden xl:block pointer-events-auto"
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-green-500/20 flex items-center justify-center">
                    <Zap size={15} className="text-green-500" />
                  </div>
                  <div>
                    <p className="text-[9px] text-zinc-500 uppercase font-bold tracking-widest">Statut</p>
                    <p className="text-xs text-white font-bold">Commande Validée</p>
                  </div>
                </div>
              </motion.div>

              {/* Floating Badge 2 */}
              <motion.div 
                animate={{ y: [0, 8, 0] }}
                transition={{ duration: 5, repeat: Infinity, ease: "easeInOut", delay: 1 }}
                className="absolute -left-4 bottom-24 bg-black/85 backdrop-blur-xl border border-white/10 p-4 rounded-2xl shadow-2xl z-30 hidden xl:block pointer-events-auto"
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-amber-500/20 flex items-center justify-center">
                    <Users size={15} className="text-amber-500" />
                  </div>
                  <div>
                    <p className="text-[9px] text-zinc-500 uppercase font-bold tracking-widest">IA Seven T</p>
                    <p className="text-xs text-white font-bold">1 240 conversions/mois</p>
                  </div>
                </div>
              </motion.div>
            </div>
          </div>

          {/* Form Column (Right) */}
          <div className="lg:col-span-6">
            <motion.div
              initial={{ opacity: 0, x: 30 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
              className="card bg-zinc-900/30 border border-white/[0.05] p-6 md:p-8 rounded-[2rem] shadow-2xl relative overflow-hidden backdrop-blur-xl"
            >
              <div className="absolute top-0 right-0 w-32 h-32 bg-amber-500/5 blur-2xl rounded-full pointer-events-none" />
              
              {submitted ? (
                <motion.div 
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="py-12 text-center space-y-6"
                >
                  <div className="w-16 h-16 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mx-auto shadow-inner">
                    <CheckCircle2 className="w-8 h-8 text-emerald-400" />
                  </div>
                  <div className="space-y-2">
                    <h3 className="text-xl font-bold text-white">Demande reçue !</h3>
                    <p className="text-sm text-zinc-400 font-manrope leading-relaxed max-w-sm mx-auto">
                      Merci pour votre intérêt. Notre équipe analyse votre profil et vous recontactera sous 24h pour organiser votre démonstration personnalisée.
                    </p>
                  </div>
                  <button 
                    onClick={() => setSubmitted(false)}
                    className="text-xs text-amber-500 font-bold uppercase tracking-widest hover:text-amber-400 transition-colors"
                  >
                    Envoyer une autre demande
                  </button>
                </motion.div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-5">
                  <div className="space-y-2">
                    <h3 className="text-xl font-bold text-white">Demander une démo</h3>
                    <p className="text-xs text-zinc-500 leading-relaxed font-manrope">
                      Veuillez renseigner vos coordonnées pour que notre équipe prépare un scénario adapté à votre activité.
                    </p>
                  </div>

                  <div className="space-y-4">
                    {/* Nom */}
                    <div className="space-y-1.5">
                      <label className="text-[10px] uppercase font-bold tracking-wider text-zinc-500 flex items-center gap-1.5">
                        <User size={12} />
                        Nom Complet <span className="text-amber-500">*</span>
                      </label>
                      <input
                        type="text"
                        name="name"
                        required
                        value={formData.name}
                        onChange={handleChange}
                        placeholder="Ex: Steven Yapo"
                        className="w-full px-4 py-3 bg-[#0d0d0d] border border-white/10 rounded-xl text-sm text-gray-200 outline-none focus:border-amber-500/50 focus:ring-1 focus:ring-amber-500/50 transition-all placeholder-zinc-700"
                      />
                    </div>

                    {/* Email & Téléphone (Grid) */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {/* Email */}
                      <div className="space-y-1.5">
                        <label className="text-[10px] uppercase font-bold tracking-wider text-zinc-500 flex items-center gap-1.5">
                          <Mail size={12} />
                          Email professionnel <span className="text-amber-500">*</span>
                        </label>
                        <input
                          type="email"
                          name="email"
                          required
                          value={formData.email}
                          onChange={handleChange}
                          placeholder="Ex: contact@entreprise.com"
                          className="w-full px-4 py-3 bg-[#0d0d0d] border border-white/10 rounded-xl text-sm text-gray-200 outline-none focus:border-amber-500/50 focus:ring-1 focus:ring-amber-500/50 transition-all placeholder-zinc-700"
                        />
                      </div>

                      {/* Téléphone */}
                      <div className="space-y-1.5">
                        <label className="text-[10px] uppercase font-bold tracking-wider text-zinc-500 flex items-center gap-1.5">
                          <Phone size={12} />
                          Téléphone / WhatsApp
                        </label>
                        <input
                          type="tel"
                          name="phone"
                          value={formData.phone}
                          onChange={handleChange}
                          placeholder="Ex: +225 07080910"
                          className="w-full px-4 py-3 bg-[#0d0d0d] border border-white/10 rounded-xl text-sm text-gray-200 outline-none focus:border-amber-500/50 focus:ring-1 focus:ring-amber-500/50 transition-all placeholder-zinc-700"
                        />
                      </div>
                    </div>

                    {/* Entreprise */}
                    <div className="space-y-1.5">
                      <label className="text-[10px] uppercase font-bold tracking-wider text-zinc-500 flex items-center gap-1.5">
                        <Building2 size={12} />
                        Nom de l'entreprise
                      </label>
                      <input
                        type="text"
                        name="company"
                        value={formData.company}
                        onChange={handleChange}
                        placeholder="Ex: Seven-T Corp"
                        className="w-full px-4 py-3 bg-[#0d0d0d] border border-white/10 rounded-xl text-sm text-gray-200 outline-none focus:border-amber-500/50 focus:ring-1 focus:ring-amber-500/50 transition-all placeholder-zinc-700"
                      />
                    </div>

                    {/* Message */}
                    <div className="space-y-1.5">
                      <label className="text-[10px] uppercase font-bold tracking-wider text-zinc-500">
                        Votre projet / Besoins spécifiques
                      </label>
                      <textarea
                        name="message"
                        rows={3}
                        value={formData.message}
                        onChange={handleChange}
                        placeholder="Parlez-nous de vos besoins en automatisation WhatsApp..."
                        className="w-full px-4 py-3 bg-[#0d0d0d] border border-white/10 rounded-xl text-sm text-gray-200 outline-none focus:border-amber-500/50 focus:ring-1 focus:ring-amber-500/50 transition-all placeholder-zinc-700 resize-none font-manrope"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full mt-2 flex items-center justify-center gap-2 py-4 rounded-xl bg-amber-500 text-black hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed font-bold uppercase tracking-widest text-xs transition-all hover:scale-[1.02] active:scale-[0.98] shadow-[0_15px_30px_-10px_rgba(245,158,11,0.3)]"
                  >
                    {loading ? (
                      <>Envoi en cours...</>
                    ) : (
                      <>
                        Demander ma démo <Send size={12} />
                      </>
                    )}
                  </button>
                </form>
              )}
            </motion.div>
          </div>

        </div>
      </div>
    </section>
  );
};
