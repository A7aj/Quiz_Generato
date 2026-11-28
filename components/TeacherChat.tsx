
import React, { useState, useRef, useEffect } from 'react';
import { GoogleGenAI } from "@google/genai";
import { generateTeacherChatResponse, callGeminiWithFallback } from '../services/geminiService';
import { ChatMessage } from '../types';
import { 
  MessageSquare, 
  ChevronUp, 
  Minus, 
  X, 
  Send, 
  GraduationCap, 
  Sparkles,
  Bot
} from 'lucide-react';
import { VoiceInputButton } from './VoiceInputButton';

interface TeacherChatProps {
  summaryContext: string;
}

const TeacherChat: React.FC<TeacherChatProps> = ({ summaryContext }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: 'model', text: 'مرحباً بك! أنا معلمك الذكي المدعوم بـ Gemini 3.8. 👨‍🏫\nهل وجدت صعوبة في فهم أي جزء من ملخص الدرس؟ اسألني وسأشرح لك ببساطة وبأمثلة عملية.' }
  ]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isOpen]);

  const handleSendMessage = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!inputValue.trim() || isLoading) return;

    const userMsg: ChatMessage = { role: 'user', text: inputValue };
    setMessages(prev => [...prev, userMsg]);
    setInputValue('');
    setIsLoading(true);

    try {
        const ai = process.env.API_KEY ? new GoogleGenAI({ apiKey: process.env.API_KEY }) : null;
        const { prompt } = generateTeacherChatResponse(messages, userMsg.text, summaryContext);

        const response = await callGeminiWithFallback(ai, {
            contents: prompt,
        });

        const aiText = response.text.trim();
        setMessages(prev => [...prev, { role: 'model', text: aiText }]);

    } catch (error) {
        console.error("Chat error:", error);
        setMessages(prev => [...prev, { role: 'model', text: 'عذراً، حدث خطأ في الاتصال. حاول مرة أخرى.' }]);
    } finally {
        setIsLoading(false);
    }
  };

  // Render minimized or closed state
  if (!isOpen) {
    return (
      <button
        onClick={() => setIsOpen(true)}
        className="fixed bottom-6 left-6 z-50 flex items-center gap-2.5 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white px-5 py-3 rounded-full shadow-xl shadow-indigo-600/30 transition-all hover:scale-105 active:scale-95 group"
      >
        <div className="relative">
          <GraduationCap className="w-5 h-5" />
          <span className="absolute -top-1 -right-1 w-2 h-2 bg-emerald-400 rounded-full animate-ping"></span>
        </div>
        <span className="font-bold text-sm">اسأل المعلم الذكي</span>
      </button>
    );
  }

  return (
    <div className={`fixed z-50 transition-all duration-300 ease-in-out shadow-2xl overflow-hidden border border-slate-200/80 flex flex-col bg-white
      ${isMinimized 
        ? 'bottom-6 left-6 w-72 h-14 rounded-2xl' 
        : 'bottom-6 left-6 w-[92vw] sm:w-96 h-[520px] max-h-[80vh] rounded-3xl'
      }`}
    >
      {/* Header */}
      <div 
        className="bg-gradient-to-r from-indigo-600 to-blue-600 p-3.5 px-4 flex justify-between items-center cursor-pointer select-none"
        onClick={() => setIsMinimized(!isMinimized)}
      >
        <div className="flex items-center gap-2.5 text-white">
           <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center">
             <GraduationCap className="w-5 h-5 text-white" />
           </div>
           <div>
             <span className="font-bold text-sm block">المعلم الذكي</span>
             <span className="text-[10px] text-indigo-100 flex items-center gap-1 font-medium">
               <Sparkles className="w-2.5 h-2.5 text-amber-300" />
               Gemini Flash
             </span>
           </div>
        </div>
        <div className="flex items-center gap-1">
            <button 
                type="button"
                onClick={(e) => { e.stopPropagation(); setIsMinimized(!isMinimized); }}
                className="text-white/80 hover:text-white hover:bg-white/10 rounded-lg p-1.5 transition"
                title={isMinimized ? "تكبير" : "تصغير"}
            >
                {isMinimized ? <ChevronUp className="w-4 h-4" /> : <Minus className="w-4 h-4" />}
            </button>
            <button 
                type="button"
                onClick={(e) => { e.stopPropagation(); setIsOpen(false); }}
                className="text-white/80 hover:text-white hover:bg-white/10 rounded-lg p-1.5 transition"
                title="إغلاق"
            >
                <X className="w-4 h-4" />
            </button>
        </div>
      </div>

      {/* Chat Body */}
      {!isMinimized && (
        <>
            <div className="flex-grow overflow-y-auto p-4 space-y-3.5 bg-slate-50/70">
                {messages.map((msg, idx) => (
                    <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-start' : 'justify-end'}`}>
                        <div 
                            className={`max-w-[85%] p-3.5 rounded-2xl text-xs sm:text-sm leading-relaxed whitespace-pre-wrap ${
                                msg.role === 'user' 
                                ? 'bg-indigo-600 text-white rounded-br-xs shadow-xs' 
                                : 'bg-white text-slate-800 border border-slate-200/80 rounded-bl-xs shadow-xs'
                            }`}
                        >
                            {msg.text}
                        </div>
                    </div>
                ))}
                {isLoading && (
                     <div className="flex justify-end">
                        <div className="bg-white border border-slate-200 p-3 rounded-2xl rounded-bl-xs shadow-xs">
                            <div className="flex items-center space-x-1 space-x-reverse">
                                <div className="w-2 h-2 bg-indigo-500 rounded-full animate-bounce"></div>
                                <div className="w-2 h-2 bg-indigo-500 rounded-full animate-bounce delay-100"></div>
                                <div className="w-2 h-2 bg-indigo-500 rounded-full animate-bounce delay-200"></div>
                            </div>
                        </div>
                    </div>
                )}
                <div ref={messagesEndRef} />
            </div>

            {/* Input Area */}
            <form onSubmit={handleSendMessage} className="p-3 bg-white border-t border-slate-100 flex items-center gap-1.5">
                <input
                    type="text"
                    value={inputValue}
                    onChange={(e) => setInputValue(e.target.value)}
                    placeholder="اكتب استفسارك للمعلّم..."
                    className="flex-grow px-3.5 py-2.5 bg-slate-50 text-slate-900 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/10 text-xs sm:text-sm placeholder-slate-400 transition"
                    disabled={isLoading}
                />
                <VoiceInputButton
                    currentValue={inputValue}
                    onValueChange={(val) => setInputValue(val)}
                    size="icon-only"
                />
                <button 
                    type="submit"
                    disabled={!inputValue.trim() || isLoading}
                    className="p-2.5 bg-gradient-to-r from-indigo-600 to-blue-600 text-white rounded-xl hover:from-indigo-500 hover:to-blue-500 disabled:opacity-40 disabled:cursor-not-allowed shadow-xs transition"
                >
                    <Send className="w-4 h-4" />
                </button>
            </form>
        </>
      )}
    </div>
  );
};

export default TeacherChat;
