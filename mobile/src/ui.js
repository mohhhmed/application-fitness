import { useState } from 'react';
import { Platform, Pressable, SafeAreaView, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';

// Couleurs relevées sur la maquette Figma
export const C = {
  bg: '#F8F8F6',
  ink: '#0F1419',
  lime: '#B7FF3B',
  mute: '#6B6E6B', // contraste 4,5:1 minimum sur le fond clair
  line: '#D4D5D3',
  soft: '#EAEAE9',
  off: '#E6E7E5',
};
export const ICON = { 'Course à pied': 'run', 'Marche à pied': 'walk', Musculation: 'dumbbell', Natation: 'swim', Vélo: 'bike', Randonnée: 'hiking', Yoga: 'yoga' };

export const Screen = ({ children }) => (
  <SafeAreaView style={{ flex: 1, backgroundColor: C.bg, paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 0 }}>
    {children}
  </SafeAreaView>
);

export const IconBox = ({ name, size = 44 }) => (
  <View style={[s.iconBox, { width: size, height: size }]}>
    <Icon name={name ?? 'heart-pulse'} size={size * 0.5} color={C.ink} />
  </View>
);

// Barre du haut : bouton carré à gauche + titre centré
export const Header = ({ title, icon, onPress }) => (
  <View style={s.header}>
    <Text style={s.title}>{title}</Text>
    <Pressable style={s.headBtn} onPress={onPress}>
      <Icon name={icon} size={22} color={C.ink} />
    </Pressable>
  </View>
);

export const Chip = ({ label, on, small = false, onPress }) => (
  <Pressable onPress={onPress} style={[s.chip, small && s.chipSmall, on && s.chipOn]}>
    <Text style={[s.chipTxt, small && { fontSize: 14 }, on && { color: '#fff' }]}>{label}</Text>
  </Pressable>
);

// Champ : label au-dessus, valeur à gauche, unité (texte) ou icône (noeud) à droite
/** @param {{ label: any, suffix?: any, error?: any, style?: any, [prop: string]: any }} props */
export function Field({ label, suffix, error, style, ...props }) {
  const [focus, setFocus] = useState(false);
  return (
    <View style={style}>
      {typeof label === 'string' ? <Text style={s.label}>{label}</Text> : label}
      <View style={[s.box, (focus || error) && s.boxOn]}>
        <TextInput
          {...props}
          style={s.input}
          placeholderTextColor="#A9ABA9"
          onFocus={() => setFocus(true)}
          onBlur={() => setFocus(false)}
        />
        {typeof suffix === 'string' ? <Text style={s.unit}>{suffix}</Text> : suffix}
      </View>
    </View>
  );
}

export const Button = ({ label, onPress, disabled = false, outline = false }) => (
  <Pressable
    onPress={onPress}
    disabled={disabled}
    style={[s.btn, outline ? s.btnOutline : disabled ? { backgroundColor: C.off } : { backgroundColor: C.lime }]}
  >
    <Text style={[s.btnTxt, disabled && !outline && { color: '#A3A5A3' }]}>{label}</Text>
  </Pressable>
);

export const s = StyleSheet.create({
  iconBox: { backgroundColor: C.soft, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  header: { height: 56, marginHorizontal: 24, marginTop: 8, justifyContent: 'center' },
  title: { position: 'absolute', left: 0, right: 0, top: 0, lineHeight: 56, textAlign: 'center', fontSize: 16, fontWeight: '700', color: C.ink },
  headBtn: { width: 40, height: 40, borderRadius: 12, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  chip: { height: 34, paddingHorizontal: 16, borderRadius: 17, borderWidth: 1, borderColor: C.line, justifyContent: 'center' },
  chipSmall: { paddingHorizontal: 14 },
  chipOn: { backgroundColor: C.ink, borderColor: C.ink },
  chipTxt: { fontSize: 14, fontWeight: '600', color: C.ink },
  label: { fontSize: 14, fontWeight: '600', color: C.ink, marginBottom: 8 },
  box: { height: 48, borderRadius: 16, borderWidth: 1, borderColor: C.line, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center' },
  boxOn: { borderWidth: 2, borderColor: C.ink, paddingHorizontal: 15 },
  // minWidth 0 : le champ rétrécit dans une demi-colonne et laisse la place à son unité
  input: { flex: 1, minWidth: 0, fontSize: 16, color: C.ink, paddingVertical: 0 },
  unit: { fontSize: 14, fontWeight: '600', color: C.mute, marginLeft: 8 },
  btn: { height: 52, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  btnOutline: { borderWidth: 1.5, borderColor: C.ink },
  btnTxt: { fontSize: 16, fontWeight: '700', color: C.ink },
});
