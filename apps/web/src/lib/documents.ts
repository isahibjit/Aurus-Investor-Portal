import React from 'react';
import { FileText, Image as ImageIcon, File, HardDrive } from 'lucide-react';

export function formatBytes(rawSize: string | number) {
  const bytes = typeof rawSize === 'string' ? Number(rawSize || 0) : rawSize;
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

export function getFileIcon(fileName: string, className?: string) {
  const ext = fileName.split('.').pop()?.toLowerCase();
  
  if (ext === 'pdf') {
    return React.createElement(FileText, { 
      className: className || "text-red-500", 
      size: 18 
    });
  }
  
  if (['jpg', 'jpeg', 'png', 'svg'].includes(ext || '')) {
    return React.createElement(ImageIcon, { 
      className: className || "text-blue-500", 
      size: 18 
    });
  }
  
  return React.createElement(File, { 
    className: className || "text-gray-400", 
    size: 18 
  });
}
