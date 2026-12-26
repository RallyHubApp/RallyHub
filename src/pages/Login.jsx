import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/lib/AuthContext";
import { loginWithMfa } from "@/lib/authMfa";
import { finishSignIn, signInWithProvider } from "@/lib/authMfaFlow";
import { loginOutcome } from "@/lib/authBootstrap.mjs";
import MfaFlow from "@/components/MfaFlow";
import { MfaScreen } from "@/components/MfaParts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import PasswordInput from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { LogIn, Mail, Lock, Loader2 } from "lucide-react";
import AuthLayout from "@/components/AuthLayout";
import GoogleIcon from "@/components/GoogleIcon";
import { safeReturnTo } from "@/lib/authReturnTo";

export default function Login() {
  const returnTo = safeReturnTo("/app");
  const params = new URLSearchParams(window.location.search);
  const directoryMode = params.get('mode') === 'directory' || returnTo.startsWith('/directory');
  const authParams = new URLSearchParams();
  if (returnTo !== '/') authParams.set('returnTo', returnTo);
  if (directoryMode) authParams.set('mode', 'directory');
  const returnToQuery = authParams.toString() ? `?${authParams.toString()}` : '';
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [challenge,setChallenge] = useState(null);
  const auth=useAuth();
  useEffect(()=>{
    // This is a server-verified existing session, not a local trust flag.
    if(auth?.authChecked&&auth.isAuthenticated&&!auth.authError&&!loading&&!challenge&&params.get('switch')!=='1')window.location.replace(returnTo);
  },[auth?.authChecked,auth?.isAuthenticated,auth?.authError,challenge,loading,returnTo]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const result = await loginWithMfa(email,password);
      const outcome=loginOutcome(result);
      if(outcome==='challenge'){setPassword('');setChallenge(result);return;}
      if(outcome!=='signed_in')throw Error('Sign-in is incomplete. Please try again.');
      finishSignIn(result.access_token,returnTo);
    } catch (err) {
      setError(err.message || "Invalid email or password");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setError('');setLoading(true);
    try { await signInWithProvider('google',returnTo); }
    catch(err){setError(err.message||'Unable to sign in with Google');setLoading(false);}
  };
  if(challenge)return <MfaScreen><MfaFlow challenge={challenge} returnTo={returnTo}/></MfaScreen>;

  return (
    <AuthLayout
      icon={LogIn}
      title="Sign in to RallyHub"
      subtitle={directoryMode ? "Sign in and we’ll take you straight back to your Directory invitation" : "One account for RallyHub"}
      footer={
        <>
          New to RallyHub?{" "}
          <Link to={`/register${returnToQuery}`} className="text-primary font-medium hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      {directoryMode && (
        <div className="mb-5 rounded-xl border border-primary/25 bg-primary/10 p-4 text-sm text-muted-foreground">
          <strong className="text-foreground">One RallyHub account is used everywhere.</strong> Sign in with your existing account. We’ll return you automatically to the club invitation or Directory claim you started.
        </div>
      )}
      <Button
        variant="outline"
        className="w-full h-12 text-sm font-medium mb-6"
        disabled={loading}
        onClick={handleGoogle}
      >
        <GoogleIcon className="w-5 h-5 mr-2" />
        Continue with Google
      </Button>

      <div className="relative mb-6">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-border" />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-card px-3 text-muted-foreground">or</span>
        </div>
      </div>

      {error && (
        <div className="mb-4 p-3 rounded-lg bg-destructive/10 text-destructive text-sm">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <div className="relative">
            <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
            <Input
              id="email"
              type="email"
              autoComplete="email"
              autoFocus
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="pl-10 h-12"
              required
            />
          </div>
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <Link to="/forgot-password" className="text-xs text-primary hover:underline">
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
            <PasswordInput
              id="password"
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="pl-10 h-12"
              required
            />
          </div>
        </div>
        <Button type="submit" className="w-full h-12 font-medium" disabled={loading}>
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              Logging in...
            </>
          ) : (
            "Log in"
          )}
        </Button>
      </form>
    </AuthLayout>
  );
}