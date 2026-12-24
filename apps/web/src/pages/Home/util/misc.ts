const email = "qhtlz@yuv.aa";

const shift = -7;
/**
 * Here I'm doing a caesar cipher to avoid webscrapers finding my email
 * and sending me spam and putting my compsci degree to real use 😎😎😎
 */
export const getEmail = () =>
  String.fromCharCode(
    ...email.split("").map((char) => {
      const charCode = char.toLowerCase().charCodeAt(0);
      if (charCode >= 97 && charCode <= 122) {
        return ((((charCode - 96 + shift) % 26) + 26) % 26) + 96;
      }
      return charCode;
    }),
  );
