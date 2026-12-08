import React from 'react';
import { Linking, View } from 'react-native';
import { WebView } from 'react-native-webview';

/** Google Search grounding requires showing Google's search suggestions exactly as provided. */
export function SearchSuggestions({ html }: { html: string }) {
  return (
    <View style={{ height: 64, borderRadius: 12, overflow: 'hidden' }}>
      <WebView originWhitelist={['*']} source={{ html: `<meta name="viewport" content="width=device-width,initial-scale=1">${html}` }} scrollEnabled={false}
        onShouldStartLoadWithRequest={(r) => { if (r.url.startsWith('http')) { Linking.openURL(r.url); return false; } return true; }} />
    </View>
  );
}
