import { Image } from 'react-native';

interface TrainIconProps {
  size: number;
  color: string;
  label?: string;
}

/** A filled train seen from the side. The icon font has none, and Apple's is only an outline. */
export function TrainIcon({ size, color, label }: TrainIconProps) {
  return (
    <Image
      source={require('../assets/train.png')}
      style={{ width: size, height: size }}
      tintColor={color}
      accessible={label !== undefined}
      accessibilityRole="image"
      accessibilityLabel={label}
    />
  );
}
