import { Stack, useRouter, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { LogBox, StatusBar } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { useIconFonts } from "@/src/hooks/use-icon-fonts";
import { useBrandFonts } from "@/src/hooks/use-brand-fonts";
import { AuthProvider, useAuth } from "@/src/auth";
import { ConnectionProvider } from "@/src/connection";
import { ConnectionBanner } from "@/src/components/ConnectionBanner";
import { ToastProvider } from "@/src/components/Toast";
import { ConfirmModalProvider } from "@/src/components/ConfirmModal";
import { SyncProvider } from "@/src/sync";
import { LanguageProvider } from "@/src/i18n";
import { TopBanner } from "@/src/components/TopBanner";
import { colors } from "@/src/theme";

LogBox.ignoreAllLogs(true);
SplashScreen.preventAutoHideAsync();

function RouteGuard() {
  const { user, loading } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    const onIndex = !segments[0];
    const onLogin = segments[0] === "login";
    if (onIndex) return; // Let index.tsx display the branded splash screen before navigating
    if (!user && !onLogin) {
      router.replace("/login");
    } else if (user && onLogin) {
      router.replace("/(tabs)/dashboard");
    }
  }, [user, loading, segments, router]);

  return null;
}

export default function RootLayout() {
  const [iconsLoaded, iconError] = useIconFonts();
  const [brandLoaded, brandError] = useBrandFonts();
  const loaded = iconsLoaded && brandLoaded;
  const error = iconError || brandError;

  useEffect(() => {
    if (loaded || error) SplashScreen.hideAsync();
  }, [loaded, error]);

  if (!loaded && !error) return null;

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" backgroundColor={colors.bg} />
      <ConnectionProvider>
        <AuthProvider>
          <LanguageProvider>
            <ToastProvider>
              <ConfirmModalProvider>
                <SyncProvider>
                  <RouteGuard />
                  <ConnectionBanner />
                  <Stack
                    screenOptions={{
                      headerShown: true,
                      header: () => <TopBanner />,
                      contentStyle: { backgroundColor: colors.bg }
                    }}
                  >
                    <Stack.Screen name="login" options={{ headerShown: false }} />
                    <Stack.Screen name="index" options={{ headerShown: false }} />
                    <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                  </Stack>
                </SyncProvider>
              </ConfirmModalProvider>
            </ToastProvider>
          </LanguageProvider>
        </AuthProvider>
      </ConnectionProvider>
    </SafeAreaProvider>
  );
}
