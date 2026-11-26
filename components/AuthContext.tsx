"use client";
import { createContext, useContext } from "react";

export interface AuthState { email: string | null; isAdmin: boolean; logout: () => void }
export const AuthCtx = createContext<AuthState>({ email: null, isAdmin: false, logout: () => undefined });
export const useAuth = () => useContext(AuthCtx);
