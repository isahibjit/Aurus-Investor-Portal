import React, { useState, useEffect } from 'react';
import { Upload, X, File, ShieldCheck, AlertCircle, Image as ImageIcon } from 'lucide-react';
import { cn } from '../../lib/utils';

interface UploadDropzoneProps {
  onUpload: (files: File[]) => void;
  allowedTypes?: string[];
  maxSizeMB?: number;
  maxFiles?: number;
  onFileSelect?: (files: File[]) => void;
  className?: string;
  dropzoneClassName?: string;
}

export const UploadDropzone: React.FC<UploadDropzoneProps> = ({
  onUpload,
  allowedTypes = ['.pdf', '.jpg', '.png'],
  maxSizeMB = 10,
  maxFiles = 3,
  onFileSelect: onUploadDropzoneFileSelect,
  className,
  dropzoneClassName,
}) => {
  const [dragActive, setDragActive] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);

  const normalizeAllowedTypes = allowedTypes.map((type) => type.toLowerCase());

  const validateFiles = (incoming: File[]) => {
    if (!incoming.length) {
      setError('No files selected.');
      return null;
    }

    if (incoming.length > maxFiles) {
      setError(`You can upload up to ${maxFiles} file(s) at a time.`);
      return null;
    }

    const invalidType = incoming.find((file) => {
      const lowerName = file.name.toLowerCase();
      return !normalizeAllowedTypes.some((allowedType) =>
        lowerName.endsWith(allowedType),
      );
    });
    if (invalidType) {
      setError(`Unsupported file type: ${invalidType.name}`);
      return null;
    }

    const maxBytes = maxSizeMB * 1024 * 1024;
    const oversized = incoming.find((file) => file.size > maxBytes);
    if (oversized) {
      setError(`${oversized.name} exceeds ${maxSizeMB}MB.`);
      return null;
    }

    setError(null);
    return incoming;
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") setDragActive(true);
    else if (e.type === "dragleave") setDragActive(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const newFiles = Array.from(e.dataTransfer.files).slice(0, maxFiles);
      const validated = validateFiles(newFiles);
      if (!validated) return;
      if (onUploadDropzoneFileSelect) {
         onUploadDropzoneFileSelect(validated);
         return;
      }
      setFiles(validated);
    }
  };

  const removeFile = (idx: number) => {
    setFiles(files.filter((_, i) => i !== idx));
  };

  return (
    <div className={cn('space-y-4', className)}>
      <div 
        onDragEnter={handleDrag}
        onDragLeave={handleDrag}
        onDragOver={handleDrag}
        onDrop={handleDrop}
        className={cn(
          'relative rounded-2xl border-2 border-dashed p-8 text-center transition-all',
          dragActive ? 'scale-[1.01] border-primary/50 bg-primary/5' : 'border-border/80 bg-surface-muted/30 hover:bg-surface-muted/50',
          files.length >= maxFiles ? 'cursor-not-allowed opacity-50' : 'cursor-pointer',
          dropzoneClassName,
        )}
      >
        <div className="flex flex-col items-center">
           <div className={`p-4 rounded-2xl ${dragActive ? 'bg-primary/20 text-primary' : 'bg-background text-text-secondary'} transition-all shadow-sm mb-4`}>
              <Upload size={28} className={dragActive ? 'scale-105' : ''} />
           </div>
           <h3 className="text-sm font-bold text-text-primary mb-1">Secure Dropzone</h3>
           <p className="text-xs text-text-secondary mb-6 max-w-[200px] mx-auto leading-relaxed">
             Drop your {allowedTypes.join(', ')} files here or click to browse.
           </p>
           
           <input 
             type="file" 
             multiple 
             className="absolute inset-0 opacity-0 cursor-pointer" 
             onChange={(e) => {
               if (!e.target.files) return;
                const selected = Array.from(e.target.files).slice(0, maxFiles);
                const validated = validateFiles(selected);
                if (!validated) return;
                if (onUploadDropzoneFileSelect) {
                    onUploadDropzoneFileSelect(validated);
                    return;
                }
                setFiles(validated);
              }}
             disabled={files.length >= maxFiles}
           />
        </div>

        {/* Audit Disclaimer */}
        <div className="flex items-center justify-center gap-2 text-[10px] uppercase tracking-wider font-bold text-text-secondary/60 bg-background/50 py-2 rounded-lg border border-border/50 w-full">
           <ShieldCheck size={12} className="text-primary" />
           Audited Compliance Upload
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-danger/20 bg-danger/5 px-4 py-3 text-xs text-danger animate-in fade-in slide-in-from-top-1">
          <AlertCircle size={14} />
          <span className="font-medium">{error}</span>
        </div>
      )}

      {files.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <p className="text-[11px] font-bold text-text-secondary uppercase tracking-wider">Queue ({files.length}/{maxFiles})</p>
            {files.length > 0 && (
                <button onClick={() => setFiles([])} className="text-[10px] font-bold text-text-secondary hover:text-danger uppercase tracking-wider">Clear</button>
            )}
          </div>
          <div className="space-y-2">
            {files.map((f, i) => (
                <div key={i} className="flex items-center justify-between p-3 bg-surface border border-border/60 rounded-xl group hover:border-primary/30 transition-all shadow-sm">
                <div className="flex items-center gap-3">
                    <FilePreview file={f} />
                    <div className="min-w-0">
                        <p className="text-xs font-bold text-text-primary truncate max-w-[140px]">{f.name}</p>
                        <p className="text-[10px] text-text-secondary font-medium mt-0.5">{(f.size / 1024 / 1024).toFixed(2)} MB</p>
                    </div>
                </div>
                <button onClick={() => removeFile(i)} className="p-1.5 text-text-secondary/40 hover:text-danger hover:bg-danger/10 rounded-md transition-all">
                    <X size={14} />
                </button>
                </div>
            ))}
          </div>
          <button 
            onClick={() => onUpload(files)}
            className="w-full mt-2 py-3.5 bg-primary text-white rounded-xl font-bold text-sm hover:bg-primary-hover active:scale-[0.98] transition-all shadow-md shadow-primary/20"
          >
            Start Secure Upload
          </button>
        </div>
      )}
    </div>
  );
};

function FilePreview({ file }: { file: File }) {
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!file.type.startsWith('image/')) return;

    const reader = new FileReader();
    reader.onloadend = () => {
      setPreview(reader.result as string);
    };
    reader.readAsDataURL(file);
    return () => {
        // cleanup not strictly necessary for data urls but good hygiene if we used object urls
    };
  }, [file]);

  if (preview) {
    return (
      <div className="h-10 w-10 relative rounded-lg overflow-hidden border border-border bg-surface-muted shrink-0">
        <img src={preview} alt="Preview" className="h-full w-full object-cover" />
      </div>
    );
  }

  return (
    <div className="h-10 w-10 bg-surface-muted rounded-lg flex items-center justify-center text-text-secondary group-hover:text-primary transition-colors shrink-0">
      <File size={18} />
    </div>
  );
}
