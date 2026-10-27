import React from 'react';
import { ShieldCheck, Lock, FileText, ArrowRight, UserCheck } from 'lucide-react';

export const SecureUploadAnimation = () => {
  return (
    <div className="flex flex-col items-center justify-center p-8 space-y-6 animate-in fade-in duration-500">
      
      {/* Animation Container */}
      <div className="relative flex items-center justify-center w-full max-w-[200px] h-24">
        
        {/* Investor Side */}
        <div className="absolute left-0 flex flex-col items-center gap-2">
            <div className="h-12 w-12 rounded-full bg-surface-muted border border-border flex items-center justify-center z-10">
                <FileText size={20} className="text-text-secondary" />
            </div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-text-secondary opacity-60">You</span>
        </div>

        {/* Connection Line */}
        <div className="absolute top-6 left-12 right-12 h-0.5 bg-gradient-to-r from-border via-primary to-border overflow-hidden">
            <div className="w-full h-full bg-primary/50 animate-progress-indeterminate" />
        </div>

        {/* Traveling Lock */}
        <div className="absolute inset-0 flex items-center justify-center">
            <div className="h-10 w-10 rounded-full bg-primary text-white flex items-center justify-center shadow-lg shadow-primary/20 animate-pulse z-20">
                <Lock size={18} />
            </div>
        </div>

        {/* Solicitor Side */}
        <div className="absolute right-0 flex flex-col items-center gap-2">
            <div className="h-12 w-12 rounded-full bg-surface-muted border border-primary/20 flex items-center justify-center z-10">
                <UserCheck size={20} className="text-primary" />
            </div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-primary opacity-80">Solicitor</span>
        </div>
      </div>

      {/* Text Content */}
      <div className="text-center space-y-2">
        <h3 className="text-lg font-bold text-text-primary">Encrypting & Uploading...</h3>
        <p className="text-xs text-text-secondary leading-relaxed max-w-[250px] mx-auto">
            Your document is being securely transmitted. Only your assigned Solicitor will have access to decrypt and view this file.
        </p>
      </div>

      <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/10 text-emerald-600 border border-emerald-500/20 text-[10px] font-bold uppercase tracking-wider">
        <ShieldCheck size={12} />
        End-to-End Secure
      </div>

    </div>
  );
};
