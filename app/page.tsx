"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import ReactMarkdown from "react-markdown";
import { analyzeFood, chatWithAI, ChatMessage, ChatSession } from "./actions";

export default function Home() {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [isChatLoading, setIsChatLoading] = useState(false);
  
  const [isLoaded, setIsLoaded] = useState(false);
  
  useEffect(() => {
    const storedSessions = localStorage.getItem("ai_nutrition_sessions");
    if (storedSessions) {
      try {
        const parsed = JSON.parse(storedSessions);
        setSessions(parsed);
        
        // Restore active session if it exists in the loaded sessions
        const storedActiveId = localStorage.getItem("ai_nutrition_current_session_id");
        if (storedActiveId) {
          const session = parsed.find((s: ChatSession) => s.id === storedActiveId);
          if (session) {
            setCurrentSessionId(session.id);
            setPreview(session.previewImage);
            setChatHistory(session.history);
            setFeedback(session.history.find((m: ChatMessage) => m.role === 'assistant')?.content || null);
          }
        }
      } catch (e) {
        console.error("Failed to parse stored sessions:", e);
      }
    }
    setIsLoaded(true);
  }, []);

  useEffect(() => {
    if (!isLoaded) return;
    
    try {
      localStorage.setItem("ai_nutrition_sessions", JSON.stringify(sessions));
    } catch (e) {
      if (e instanceof DOMException && e.name === 'QuotaExceededError') {
        setError("Storage limit reached. Please delete some old analyses to save new ones.");
      }
    }
  }, [sessions, isLoaded]);

  useEffect(() => {
    if (!isLoaded) return;
    
    if (currentSessionId) {
      localStorage.setItem("ai_nutrition_current_session_id", currentSessionId);
    } else {
      localStorage.removeItem("ai_nutrition_current_session_id");
    }
  }, [currentSessionId, isLoaded]);

  const createImageVariants = (base64: string): Promise<{ preview: string; thumbnail: string }> => {
    return new Promise((resolve) => {
      const img = new window.Image();
      img.onload = () => {
        const getResized = (maxSize: number, quality: number) => {
          const canvas = document.createElement("canvas");
          let width = img.width;
          let height = img.height;
          if (width > height) {
            if (width > maxSize) {
              height *= maxSize / width;
              width = maxSize;
            }
          } else {
            if (height > maxSize) {
              width *= maxSize / height;
              height = maxSize;
            }
          }
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx?.drawImage(img, 0, 0, width, height);
          return canvas.toDataURL("image/jpeg", quality);
        };
        resolve({
          preview: getResized(800, 0.8),
          thumbnail: getResized(100, 0.7)
        });
      };
      img.src = base64;
    });
  };

  const startNewChat = () => {
    setCurrentSessionId(null);
    setImage(null);
    setPreview(null);
    setFeedback(null);
    setChatHistory([]);
    setError(null);
  };

  const loadSession = (sessionId: string) => {
    const session = sessions.find((s) => s.id === sessionId);
    if (session) {
      setCurrentSessionId(session.id);
      setPreview(session.previewImage);
      setChatHistory(session.history);
      setFeedback(session.history.find(m => m.role === 'assistant')?.content || null);
      setImage(null);
      setError(null);
    }
  };

  const deleteSession = (e: React.MouseEvent, sessionId: string) => {
    e.stopPropagation();
    const updatedSessions = sessions.filter(s => s.id !== sessionId);
    setSessions(updatedSessions);
    if (currentSessionId === sessionId) {
      startNewChat();
    }
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setImage(file);
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64 = reader.result as string;
        setPreview(base64);
      };
      reader.readAsDataURL(file);
      setFeedback(null);
      setError(null);
      setChatHistory([]);
      setCurrentSessionId(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!image) return;

    setLoading(true);
    setFeedback(null);
    setError(null);
    setChatHistory([]);

    const formData = new FormData();
    formData.append("image", image);

    try {
      const result = await analyzeFood(formData);
      if (result.error) {
        setError(result.error);
      } else {
        const feedback = result.feedback ?? null;
        setFeedback(feedback);
        if (feedback) {
          const newHistory: ChatMessage[] = [
            { role: "system", content: "You are a professional nutritionist. Provide helpful and accurate nutritional advice based on the food analysis." },
            { role: "assistant", content: feedback }
          ];
          setChatHistory(newHistory);
        }
      }
    } catch (err) {
      setError("An unexpected error occurred.");
    } finally {
      setLoading(false);
    }
  };

  const handleChatSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || isChatLoading) return;

    const userMessage: ChatMessage = { role: "user", content: chatInput };
    const updatedHistory = [...chatHistory, userMessage];
    
    setChatHistory(updatedHistory);
    setChatInput("");
    setIsChatLoading(true);
    setError(null);

    if (currentSessionId) {
      setSessions(prev => prev.map(s => 
        s.id === currentSessionId ? { ...s, history: updatedHistory } : s
      ));
    }

    try {
      const result = await chatWithAI(updatedHistory);
      if (result.error) {
        setError(result.error);
      } else if (result.feedback) {
        const finalHistory: ChatMessage[] = [...updatedHistory, { role: "assistant", content: result.feedback }];
        setChatHistory(finalHistory);
        if (currentSessionId) {
          setSessions(prev => prev.map(s => 
            s.id === currentSessionId ? { ...s, history: finalHistory } : s
          ));
        }
      }
    } catch (err) {
      setError("Failed to get chat response.");
    } finally {
      setIsChatLoading(false);
    }
  };

  const handleSaveSession = async () => {
    if (!feedback || !preview || currentSessionId) return;
    
    setLoading(true);
    try {
      const { preview: compressedPreview, thumbnail } = await createImageVariants(preview);
      
      const newSession: ChatSession = {
        id: Date.now().toString(),
        title: `Analysis: ${feedback.split('\n')[0].replace(/[*#]/g, '').slice(0, 30)}...`,
        previewImage: compressedPreview,
        thumbnail: thumbnail,
        history: chatHistory,
        createdAt: Date.now()
      };
      
      setSessions(prev => [newSession, ...prev]);
      setCurrentSessionId(newSession.id);
      setPreview(compressedPreview);
    } catch (err) {
      setError("Failed to save analysis to history.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-zinc-50 font-sans dark:bg-zinc-950 text-zinc-900 dark:text-zinc-50">
      {/* Sidebar Overlay for Mobile */}
      {isSidebarOpen && (
        <div 
          className="fixed inset-0 z-40 bg-black/50 md:hidden" 
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside className={`fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r border-zinc-200 bg-white transition-transform duration-300 dark:border-zinc-800 dark:bg-zinc-900 md:relative md:translate-x-0 ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="flex items-center justify-between p-4">
          <button
            onClick={() => {
              startNewChat();
              setIsSidebarOpen(false);
            }}
            className="flex-1 rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            + New Analysis
          </button>
          <button 
            onClick={() => setIsSidebarOpen(false)}
            className="ml-2 rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 md:hidden"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 pt-0">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">History</h3>
          <div className="flex flex-col gap-2">
            {sessions.map((session) => (
              <div
                key={session.id}
                onClick={() => {
                  loadSession(session.id);
                  setIsSidebarOpen(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    loadSession(session.id);
                    setIsSidebarOpen(false);
                  }
                }}
                role="button"
                tabIndex={0}
                className={`group flex cursor-pointer items-center gap-3 rounded-lg p-2 text-left text-sm transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                  currentSessionId === session.id
                    ? "bg-zinc-100 dark:bg-zinc-800"
                    : "hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
                }`}
              >
                {(session.thumbnail || session.previewImage) && (
                  <div className="relative h-10 w-10 flex-shrink-0 overflow-hidden rounded-md border border-zinc-200 dark:border-zinc-700">
                    <Image src={session.thumbnail || session.previewImage!} alt="" fill className="object-cover" />
                  </div>
                )}
                <div className="flex-1 truncate">
                  <div className="truncate font-medium">{session.title}</div>
                  <div className="text-xs text-zinc-500">{new Date(session.createdAt).toLocaleDateString()}</div>
                </div>
                <button
                  onClick={(e) => deleteSession(e, session.id)}
                  className="opacity-0 group-hover:opacity-100 p-1 hover:text-red-500 transition-opacity"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
                </button>
              </div>
            ))}
            {sessions.length === 0 && (
              <p className="text-xs text-zinc-500 text-center py-4">No saved analyses</p>
            )}
          </div>
        </div>
      </aside>

      <div className="flex flex-1 flex-col items-center overflow-y-auto">
        <main className="flex w-full max-w-2xl flex-col gap-8 px-6 py-12 sm:py-24">
          <header className="flex items-center justify-between gap-4">
            <div className="flex flex-col gap-2 text-center sm:text-left">
              <h1 className="text-4xl font-bold tracking-tight">AI Nutritionist</h1>
              <p className="text-lg text-zinc-600 dark:text-zinc-400">
                {currentSessionId ? "View your food analysis and ask questions." : "Upload a photo of your food to get instant nutritional feedback."}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setIsSidebarOpen(true)}
                className="md:hidden rounded-full bg-zinc-100 p-2 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-50"
                title="View History"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
              </button>
              <button
                onClick={startNewChat}
                className="md:hidden rounded-full bg-zinc-900 p-2 text-white dark:bg-zinc-50 dark:text-zinc-900"
                title="New Analysis"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
              </button>
            </div>
          </header>

          {!currentSessionId && !feedback ? (
            <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
              <form onSubmit={handleSubmit} className="flex flex-col gap-6">
                <div className="flex flex-col items-center justify-center gap-4">
                  {preview ? (
                    <div className="relative aspect-square w-full max-w-xs overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800">
                      <Image
                        src={preview}
                        alt="Food preview"
                        fill
                        className="object-cover"
                      />
                    </div>
                  ) : (
                    <div className="flex aspect-square w-full max-w-xs flex-col items-center justify-center rounded-xl border-2 border-dashed border-zinc-300 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800/50">
                      <p className="text-sm text-zinc-500">No image selected</p>
                    </div>
                  )}

                  <label className="flex cursor-pointer items-center justify-center rounded-full bg-zinc-900 px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-200">
                    <span>{preview ? "Change Image" : "Select Image"}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleImageChange}
                      disabled={loading}
                    />
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={!image || loading}
                  className="w-full rounded-xl bg-blue-600 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {loading ? "Analyzing..." : "Analyze Food"}
                </button>
              </form>
            </section>
          ) : (
            <section className="flex flex-col gap-6">
              {/* Initial Analysis Result */}
              <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
                <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
                  {preview && (
                    <div className="relative aspect-square w-full sm:w-48 flex-shrink-0 overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800">
                      <Image
                        src={preview}
                        alt="Analyzed food"
                        fill
                        className="object-cover"
                      />
                    </div>
                  )}
                  <div className="flex-1">
                    <div className="flex items-center justify-between mb-3">
                      <h2 className="text-xl font-semibold">Nutritional Analysis</h2>
                      {!currentSessionId ? (
                        <button
                          onClick={handleSaveSession}
                          disabled={loading}
                          className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-500 disabled:opacity-50"
                        >
                          {loading ? "Saving..." : "Save to History"}
                        </button>
                      ) : (
                        <span className="text-xs font-medium text-zinc-500 bg-zinc-100 dark:bg-zinc-800 px-2 py-1 rounded-md">
                          Saved to History
                        </span>
                      )}
                    </div>
                    <div className="prose prose-zinc dark:prose-invert max-w-none text-sm leading-relaxed">
                      <ReactMarkdown>{feedback || ""}</ReactMarkdown>
                    </div>
                  </div>
                </div>
              </div>

              {/* Chat Section */}
              <div className="flex flex-col gap-4 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
                <h3 className="text-lg font-semibold">Follow-up Questions</h3>
                
                <div className="flex flex-col gap-6">
                  {chatHistory.filter(m => m.role !== 'system' && m.content !== feedback).map((message, index) => (
                    <div
                      key={index}
                      className={`flex flex-col ${
                        message.role === "user" ? "items-end" : "items-start"
                      }`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-4 py-2 ${
                          message.role === "user"
                            ? "bg-blue-600 text-white"
                            : "bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-50"
                        }`}
                      >
                        <div className="prose prose-zinc dark:prose-invert max-w-none text-inherit text-sm">
                          <ReactMarkdown>{message.content}</ReactMarkdown>
                        </div>
                      </div>
                    </div>
                  ))}
                  
                  {isChatLoading && (
                    <div className="flex justify-start">
                      <div className="max-w-[85%] rounded-2xl bg-zinc-100 px-4 py-2 dark:bg-zinc-800">
                        <div className="flex gap-1.5 py-1">
                          <div className="h-2 w-2 animate-bounce rounded-full bg-zinc-400"></div>
                          <div className="h-2 w-2 animate-bounce rounded-full bg-zinc-400 [animation-delay:0.2s]"></div>
                          <div className="h-2 w-2 animate-bounce rounded-full bg-zinc-400 [animation-delay:0.4s]"></div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <form onSubmit={handleChatSubmit} className="mt-4 flex gap-2">
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Ask a follow-up question..."
                    className="flex-1 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-2 text-sm focus:border-blue-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-800"
                    disabled={isChatLoading}
                  />
                  <button
                    type="submit"
                    disabled={!chatInput.trim() || isChatLoading}
                    className="rounded-xl bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-200"
                  >
                    Send
                  </button>
                </form>
              </div>
            </section>
          )}

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-600 dark:border-red-900/50 dark:bg-red-900/20 dark:text-red-400">
              {error}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
