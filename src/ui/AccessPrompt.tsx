import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { hasMusicPermission, requestMusicPermission } from '../services/library';
import { useStore } from '../store';
import { Button } from './components';
import { Text } from './Text';
import { F, radius, space, useTheme } from './theme';

/** Shown when "All music on this phone" is on but Android hasn't granted music access yet. */
export function AccessPrompt() {
  const t = useTheme();
  const wholePhone = useStore((s) => s.settings.wholePhone);
  const update = useStore((s) => s.updateSettings);
  const scan = useStore((s) => s.scan);
  const [needed, setNeeded] = useState(false);

  useEffect(() => {
    if (wholePhone) hasMusicPermission().then((ok) => setNeeded(!ok));
    else setNeeded(false);
  }, [wholePhone]);

  if (!needed) return null;
  return (
    <View style={{ backgroundColor: t.accentSoft, borderRadius: radius.md, padding: space(4), gap: space(3) }}>
      <View style={{ flexDirection: 'row', gap: space(3) }}>
        <Ionicons name="phone-portrait-outline" size={22} color={t.accent} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: t.text, fontFamily: F[700], fontSize: 15 }}>See all the music on your phone</Text>
          <Text style={{ color: t.muted, fontSize: 13, lineHeight: 19 }}>Lyra only sees your chosen folders right now. Allow music access to include songs from every folder.</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: space(2) }}>
        <Button
          small
          label="Allow access"
          onPress={async () => {
            if (await requestMusicPermission()) {
              setNeeded(false);
              scan();
            }
          }}
        />
        <Button small variant="ghost" label="Not now" onPress={() => update({ wholePhone: false })} />
      </View>
    </View>
  );
}
