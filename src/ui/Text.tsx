import { Text as RNText, TextInput as RNTextInput, type TextInputProps, type TextProps } from 'react-native';
import { F } from './theme';

/** Text with the app typeface as the default; a fontFamily in `style` still wins. */
export function Text(props: TextProps) {
  return <RNText {...props} style={[{ fontFamily: F[400] }, props.style]} />;
}

export function TextInput(props: TextInputProps) {
  return <RNTextInput {...props} style={[{ fontFamily: F[500] }, props.style]} />;
}
