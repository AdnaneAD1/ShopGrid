import React, { createContext, useContext, useEffect, ReactNode } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';

interface NotificationContextType {
  /* context helpers if needed */
}

const NotificationContext = createContext<NotificationContextType>({});

export function NotificationProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    if (Platform.OS === 'web') return;

    // Écoute des clics sur les notifications lorsque l'utilisateur tape dessus
    const subscription = Notifications.addNotificationResponseReceivedListener((response: Notifications.NotificationResponse) => {
      try {
        const data = response.notification.request.content.data;
        if (data && data.screen) {
          console.log(`[Notification Click] Redirection vers ${data.screen}`);
          const screenPath = data.screen as string;
          router.push(screenPath as any);
        }
      } catch (err) {
        console.warn('Erreur redirection notification:', err);
      }
    });

    return () => {
      subscription.remove();
    };
  }, []);

  return (
    <NotificationContext.Provider value={{}}>
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotificationContext() {
  return useContext(NotificationContext);
}
