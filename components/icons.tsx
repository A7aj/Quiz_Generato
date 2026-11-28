
import React from 'react';
import {
  Upload,
  FileText,
  Check,
  X,
  ChevronLeft,
  ChevronRight,
  Bookmark,
  FileSpreadsheet,
  Home,
  HelpCircle,
  Sparkles,
  RotateCcw,
  Clock,
  Layers,
  Award,
  BookOpen,
  Printer,
  Compass,
  ArrowRight,
  ArrowLeft,
  Brain,
  Calculator,
  MessageSquare,
  Maximize2,
  Minimize2,
  Trash2,
  Send
} from 'lucide-react';

export const UploadIcon: React.FC<{ className?: string }> = ({ className }) => (
  <Upload className={className} />
);

export const FileIcon: React.FC<{ className?: string }> = ({ className }) => (
  <FileText className={className} />
);

export const CheckIcon: React.FC<{ className?: string }> = ({ className }) => (
  <Check className={className} />
);

export const XIcon: React.FC<{ className?: string }> = ({ className }) => (
  <X className={className} />
);

export const ChevronLeftIcon: React.FC<{ className?: string }> = ({ className }) => (
  <ChevronLeft className={className} />
);

export const ChevronRightIcon: React.FC<{ className?: string }> = ({ className }) => (
  <ChevronRight className={className} />
);

export const SaveIcon: React.FC<{ className?: string }> = ({ className }) => (
  <Bookmark className={className} />
);

export const WordIcon: React.FC<{ className?: string }> = ({ className }) => (
  <FileSpreadsheet className={className} />
);

export const HomeIcon: React.FC<{ className?: string }> = ({ className }) => (
  <Home className={className} />
);

export const QuestionMarkIcon: React.FC<{ className?: string }> = ({ className }) => (
  <HelpCircle className={className} />
);

export const LightBulbIcon: React.FC<{ className?: string }> = ({ className }) => (
  <Sparkles className={className} />
);

export {
  Upload,
  FileText,
  Check,
  X,
  ChevronLeft,
  ChevronRight,
  Bookmark,
  FileSpreadsheet,
  Home,
  HelpCircle,
  Sparkles,
  RotateCcw,
  Clock,
  Layers,
  Award,
  BookOpen,
  Printer,
  Compass,
  ArrowRight,
  ArrowLeft,
  Brain,
  Calculator,
  MessageSquare,
  Maximize2,
  Minimize2,
  Trash2,
  Send
};
