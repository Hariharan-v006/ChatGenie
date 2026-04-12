import type { NativeStackScreenProps } from '@react-navigation/native-stack';

export type RootStackParamList = {
  Home: undefined;
  Import: { contactId?: string } | undefined;
  SmartReply: { contactId: string };
  LiveMode: { contactId: string };
};

export type HomeScreenProps = NativeStackScreenProps<RootStackParamList, 'Home'>;
export type ImportScreenProps = NativeStackScreenProps<RootStackParamList, 'Import'>;
export type SmartReplyScreenProps = NativeStackScreenProps<RootStackParamList, 'SmartReply'>;
export type LiveModeScreenProps = NativeStackScreenProps<RootStackParamList, 'LiveMode'>;
