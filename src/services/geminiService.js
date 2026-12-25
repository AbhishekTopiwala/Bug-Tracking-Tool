import { auth, functions } from '../firebase/config';
import { httpsCallable } from 'firebase/functions';
import { getCurrentOrgId } from './firestoreService';

async function fetchFromApi(endpoint, payload) {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('User not authenticated');
  }

  const token = await user.getIdToken();
  // Hit the Vercel API (relative path works for same domain)
  const url = endpoint;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30000);

  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('Request timed out. Please try Quick or Standard mode.', { cause: err });
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || `Request failed with status ${response.status}`);
  }

  return data.result || data;
}

export async function generateBugFromNote(note, imageBase64 = null, imageMimeType = null) {
  try {
    const orgId = getCurrentOrgId();
    console.log("Note:", note);
    console.log("Organization ID:", orgId);

    const useEmulator = import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true';
    if (useEmulator) {
      const fn = httpsCallable(functions, 'generateBugFromNote');
      const result = await fn({ note, imageBase64, imageMimeType, organizationId: orgId });
      return result.data;
    } else {
      return await fetchFromApi('/api/generate-bug-from-note', {
        note,
        imageBase64,
        imageMimeType,
        organizationId: orgId
      });
    }
  } catch (error) {
    console.error("Error calling generateBugFromNote:", error);
    throw error;
  }
}

export async function generateTestCases(inputOrDesc, imageBase64 = null, imageMimeType = null) {
  try {
    const orgId = getCurrentOrgId();
    const payload = typeof inputOrDesc === 'object' && inputOrDesc !== null
      ? {
          requirement: inputOrDesc.requirement || inputOrDesc.featureDescription || '',
          featureDescription: inputOrDesc.featureDescription || inputOrDesc.requirement || '',
          module: inputOrDesc.module || undefined,
          businessRules: inputOrDesc.businessRules || undefined,
          existingTestCases: inputOrDesc.existingTestCases || undefined,
          coverageMode: inputOrDesc.coverageMode || 'standard',
          maxCases: inputOrDesc.maxCases || undefined,
          imageBase64: inputOrDesc.imageBase64 || null,
          imageMimeType: inputOrDesc.imageMimeType || null,
          organizationId: orgId,
        }
      : {
          requirement: inputOrDesc || '',
          featureDescription: inputOrDesc || '',
          coverageMode: 'standard',
          imageBase64,
          imageMimeType,
          organizationId: orgId,
        };

    const useEmulator = import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true';
    if (useEmulator) {
      const fn = httpsCallable(functions, 'generateTestCases');
      const result = await fn(payload);
      return result.data;
    } else {
      return await fetchFromApi('/api/generate-test-cases', payload);
    }
  } catch (error) {
    console.error("Error calling generateTestCases:", error);
    throw error;
  }
}

export async function suggestSimilarBugs(title, existingBugs) {
  if (!existingBugs || existingBugs.length === 0) return [];

  try {
    const orgId = getCurrentOrgId();
    const useEmulator = import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true';
    if (useEmulator) {
      const fn = httpsCallable(functions, 'suggestSimilarBugs');
      const result = await fn({ title, existingBugs, organizationId: orgId });
      return result.data;
    } else {
      return await fetchFromApi('/api/suggest-similar-bugs', {
        title,
        existingBugs,
        organizationId: orgId
      });
    }
  } catch (error) {
    console.error("Error calling suggestSimilarBugs:", error);
    throw error;
  }
}
