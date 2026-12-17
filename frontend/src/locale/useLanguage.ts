import lang from './translation/en_us';

const dictionary = lang as Record<string, string>;

const getLabel = (key: any) => {
  try {
    const lowerCaseKey = key
      .toLowerCase()
      .replace(/[^a-zA-Z0-9]/g, '_')
      .replace(/ /g, '_');

    if (Object.prototype.hasOwnProperty.call(dictionary, lowerCaseKey) && dictionary[lowerCaseKey]) {
      return dictionary[lowerCaseKey];
    }

    const remove_underscore_fromKey = key.replace(/_/g, ' ').split(' ');

    const conversionOfAllFirstCharacterofEachWord = remove_underscore_fromKey.map(
      (word: string) => (word ? word[0].toUpperCase() + word.substring(1) : '')
    );

    const label = conversionOfAllFirstCharacterofEachWord.filter(Boolean).join(' ');
    return label;
  } catch (error) {
    return 'No translate';
  }
};

const useLanguage = () => {
  const translate = (value: any) => getLabel(value);

  return translate;
};

export default useLanguage;
