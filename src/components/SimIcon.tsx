import React from 'react';
import {
  AlertTriangle,
  Baby,
  Bike,
  Biohazard,
  Briefcase,
  Car,
  CloudRain,
  Coffee,
  Cross,
  Crown,
  Dices,
  Dumbbell,
  Flame,
  Gavel,
  GraduationCap,
  Heart,
  Home,
  Megaphone,
  Moon,
  Music,
  Newspaper,
  Pill,
  Plane,
  Radiation,
  Shield,
  Sparkles,
  Star,
  Store,
  TrainFront,
  Trees,
  TrendingDown,
  Zap,
} from 'lucide-react';
import { IconKey } from '../sim/types';

interface SimIconProps {
  icon: IconKey;
  className?: string;
}

export const SimIcon: React.FC<SimIconProps> = ({ icon, className = 'w-3.5 h-3.5' }) => {
  switch (icon) {
    case 'moon':
      return <Moon className={className} />;
    case 'coffee':
      return <Coffee className={className} />;
    case 'briefcase':
      return <Briefcase className={className} />;
    case 'tree':
      return <Trees className={className} />;
    case 'flame':
      return <Flame className={className} />;
    case 'zap':
      return <Zap className={className} />;
    case 'alert':
      return <AlertTriangle className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'music':
      return <Music className={className} />;
    case 'trending_down':
      return <TrendingDown className={className} />;
    case 'hat':
      return <Crown className={className} />;
    case 'car':
      return <Car className={className} />;
    case 'home':
      return <Home className={className} />;
    case 'heart':
      return <Heart className={className} />;
    case 'cloud_rain':
      return <CloudRain className={className} />;
    case 'star':
      return <Star className={className} />;
    case 'hospital':
      return <Cross className={className} />;
    case 'graduation':
      return <GraduationCap className={className} />;
    case 'store':
      return <Store className={className} />;
    case 'biohazard':
      return <Biohazard className={className} />;
    case 'megaphone':
      return <Megaphone className={className} />;
    case 'shield':
      return <Shield className={className} />;
    case 'dice':
      return <Dices className={className} />;
    case 'dumbbell':
      return <Dumbbell className={className} />;
    case 'pill':
      return <Pill className={className} />;
    case 'train':
      return <TrainFront className={className} />;
    case 'plane':
      return <Plane className={className} />;
    case 'baby':
      return <Baby className={className} />;
    case 'gavel':
      return <Gavel className={className} />;
    case 'bike':
      return <Bike className={className} />;
    case 'radiation':
      return <Radiation className={className} />;
    case 'newspaper':
      return <Newspaper className={className} />;
    default:
      return <Sparkles className={className} />;
  }
};
