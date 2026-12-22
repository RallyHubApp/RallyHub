import React from "react";
import { useLocation } from "react-router-dom";
import Seo from "@/components/public/Seo";

/** @param {any} props */
export default function AuthLayout({ icon: Icon, title, subtitle, footer, children }) {
  const location = useLocation();
  return (
    <>
      <Seo
        title={`${title} | RallyHub`}
        description={subtitle || 'RallyHub account access'}
        path={location.pathname}
        robots="noindex,follow"
      />
      <div className="min-h-screen flex items-center justify-center bg-background px-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-10">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-primary mb-4">
            <Icon className="w-7 h-7 text-primary-foreground" aria-hidden="true" />
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">{title}</h1>
          {subtitle && <p className="text-muted-foreground mt-2">{subtitle}</p>}
        </div>
        <div className="bg-card rounded-2xl shadow-sm border border-border p-8">
          {children}
        </div>
        {footer && (
          <p className="text-center text-sm text-muted-foreground mt-6">{footer}</p>
        )}
        <p className="mt-8 border-t border-border pt-4 text-center text-[11px] text-muted-foreground">© {new Intl.DateTimeFormat('en-IE', { year: 'numeric', timeZone: 'Europe/Dublin' }).format(new Date())} RallyHub All rights reserved.</p>
      </div>
      </div>
    </>
  );
}
