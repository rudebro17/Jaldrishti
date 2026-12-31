import {
  collection,
  doc,
  onSnapshot,
  setDoc,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  SpeciesProfileSchema,
  validateSpeciesProfileBounds,
  type SpeciesProfile,
} from '@jaldrishti/core';

export function subscribeSpeciesProfiles(
  firestore: Firestore,
  onData: (profiles: SpeciesProfile[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  return onSnapshot(
    collection(firestore, 'species_profiles'),
    (snapshot) => {
      const list: SpeciesProfile[] = [];
      for (const d of snapshot.docs) {
        const parsed = SpeciesProfileSchema.safeParse({ id: d.id, ...d.data() });
        if (parsed.success) {
          list.push(parsed.data);
        }
      }
      onData(list);
    },
    (err) => onError(err),
  );
}

export async function saveCustomSpeciesProfile(
  firestore: Firestore,
  profile: SpeciesProfile,
): Promise<SpeciesProfile> {
  const parsed = SpeciesProfileSchema.parse(profile);
  const boundErrors = validateSpeciesProfileBounds(parsed);
  if (boundErrors.length > 0) {
    throw new Error(boundErrors.join('; '));
  }
  await setDoc(doc(firestore, 'species_profiles', parsed.id), parsed);
  return parsed;
}
