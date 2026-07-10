import React from 'react';
import { motion } from 'framer-motion';
import { Share2, Twitter, Facebook, Linkedin, Link as LinkIcon } from 'lucide-react';
import { toast } from 'react-hot-toast';

export const SocialShare = () => {
  const shareUrl = "https://mysevent.app";
  const title = "SEVEN-T | Automatisation WhatsApp Intelligente & Ventes IA";

  const shareLinks = [
    {
      name: 'Twitter',
      icon: <Twitter className="w-4 h-4" />,
      url: `https://twitter.com/intent/tweet?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(title)}`,
      color: 'hover:text-[#1DA1F2]'
    },
    {
      name: 'Facebook',
      icon: <Facebook className="w-4 h-4" />,
      url: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`,
      color: 'hover:text-[#4267B2]'
    },
    {
      name: 'LinkedIn',
      icon: <Linkedin className="w-4 h-4" />,
      url: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl)}`,
      color: 'hover:text-[#0077b5]'
    }
  ];

  const copyToClipboard = () => {
    navigator.clipboard.writeText(shareUrl);
    toast.success('Lien copié dans le presse-papier !');
  };

  return (
    <div className="flex flex-col items-center gap-4 py-12 border-t border-white/5">
      <div className="flex items-center gap-2 text-zinc-500 text-xs font-medium uppercase tracking-widest">
        <Share2 className="w-3 h-3" />
        Partager SEVEN-T
      </div>
      <div className="flex items-center gap-6">
        {shareLinks.map((link) => (
          <motion.a
            key={link.name}
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.95 }}
            className={`text-zinc-400 transition-colors ${link.color}`}
            aria-label={`Partager sur ${link.name}`}
          >
            {link.icon}
          </motion.a>
        ))}
        <motion.button
          whileHover={{ scale: 1.1 }}
          whileTap={{ scale: 0.95 }}
          onClick={copyToClipboard}
          className="text-zinc-400 hover:text-white transition-colors"
          aria-label="Copier le lien"
        >
          <LinkIcon className="w-4 h-4" />
        </motion.button>
      </div>
    </div>
  );
};
