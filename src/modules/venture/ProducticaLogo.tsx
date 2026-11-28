interface Props {
  href?: string;
  className?: string;
}

export default function ProducticaLogo({ href = '/', className = '' }: Props) {
  return (
    <a href={href} className={`inline-flex shrink-0 justify-self-start ${className}`}>
      <img src="/8.png" alt="Productica" className="h-8 w-8 rounded-md object-cover" />
    </a>
  );
}
