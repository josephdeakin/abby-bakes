import { List, ListItem } from '@astryxdesign/core/List';
import { Text } from '@astryxdesign/core/Text';

interface Props {
  label: string;
  entries: { href: string; name: string; summary?: string }[];
}

export default function CatalogueList({ label, entries }: Props) {
  return (
    <section className="catalogue-list" aria-label={label}>
      <List hasDividers edge="flush">
        {entries.map(({ href, name, summary }) => (
          <ListItem
            key={href}
            href={href}
            label={
              <Text
                color="inherit"
                display="block"
                wordBreak="break-word"
                textWrap="wrap"
              >
                {name}
              </Text>
            }
            description={
              summary && (
                <Text
                  color="inherit"
                  display="block"
                  wordBreak="break-word"
                  textWrap="wrap"
                >
                  {summary}
                </Text>
              )
            }
          />
        ))}
      </List>
    </section>
  );
}
