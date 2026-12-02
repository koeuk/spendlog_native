import { Redirect } from 'expo-router';

/** Resolve the auth group entry, including redirects from protected screens. */
export default function AuthIndex() {
  return <Redirect href="/welcome" />;
}
