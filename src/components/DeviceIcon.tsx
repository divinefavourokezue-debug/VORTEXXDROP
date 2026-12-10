import React from 'react';
import {
  FileArchive,
  FileAudio,
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Laptop,
  Smartphone,
  Tablet,
} from 'lucide-react';
import { DeviceType, FileCategory } from '../types/vortexx';

export const DeviceIcon: React.FC<{ type: DeviceType; className?: string }> = ({
  type,
  className = 'h-5 w-5',
}) => {
  if (type === 'mobile') return <Smartphone className={className} aria-hidden="true" />;
  if (type === 'tablet') return <Tablet className={className} aria-hidden="true" />;
  return <Laptop className={className} aria-hidden="true" />;
};

export const FileCategoryIcon: React.FC<{ category: FileCategory; className?: string }> = ({
  category,
  className = 'h-5 w-5',
}) => {
  switch (category) {
    case 'image':
      return <FileImage className={className} aria-hidden="true" />;
    case 'video':
      return <FileVideo className={className} aria-hidden="true" />;
    case 'audio':
      return <FileAudio className={className} aria-hidden="true" />;
    case 'pdf':
      return <FileText className={className} aria-hidden="true" />;
    case 'archive':
      return <FileArchive className={className} aria-hidden="true" />;
    case 'document':
      return <FileSpreadsheet className={className} aria-hidden="true" />;
    default:
      return <FileCode2 className={className} aria-hidden="true" />;
  }
};
