import { Redirect } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';

// On the web, Google's redirect lands in the sign-in popup: hand the URL back
// to the page that opened it and close. A native app reads the redirect itself.
WebBrowser.maybeCompleteAuthSession();

/** The landing spot for Google sign-in; anyone who arrives here directly goes home. */
export default function AuthCallback() {
  return <Redirect href="/" />;
}
