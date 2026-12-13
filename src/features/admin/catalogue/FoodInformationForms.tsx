import { useState } from 'react';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import {
  allergenKinds,
  regulatedAllergens,
  specificAllergens,
  type AllergenDeclaration,
  type AllergenKind,
} from '../../../modules/catalogue/shared';
import CatalogueForm from './CatalogueForm';

function AllergenGroup({
  kind,
  declarations,
}: {
  kind: AllergenKind;
  declarations: AllergenDeclaration[];
}) {
  const [selected, setSelected] = useState(
    Object.fromEntries(declarations.map(({ allergen }) => [allergen, true])),
  );
  const [details, setDetails] = useState(
    Object.fromEntries(
      declarations.map(({ allergen, details }) => [allergen, details]),
    ),
  );

  return (
    <fieldset className="food-allergen-group">
      <legend>{allergenKinds[kind]}</legend>
      <VStack hAlign="stretch" gap={1}>
        <Text as="p" color="secondary">
          {kind === 'contains'
            ? 'Allergens used as ingredients.'
            : 'Allergens identified as a cross-contact risk.'}
        </Text>
        {Object.entries(regulatedAllergens).map(([id, label]) => {
          const specific =
            id === 'gluten-cereals' || id === 'tree-nuts'
              ? specificAllergens[id]
              : undefined;
          return (
            <VStack key={id} gap={1} hAlign="stretch">
              <CheckboxInput
                label={label}
                htmlName={`${kind}-${id}`}
                value={selected[id] ?? false}
                onChange={(checked) =>
                  setSelected((current) => ({ ...current, [id]: checked }))
                }
              />
              {specific && selected[id] && (
                <TextInput
                  label={specific}
                  description="Separate names with commas."
                  htmlName={`details-${kind}-${id}`}
                  controlClassName="admin-field"
                  value={details[id] ?? ''}
                  onChange={(value) =>
                    setDetails((current) => ({ ...current, [id]: value }))
                  }
                />
              )}
            </VStack>
          );
        })}
      </VStack>
    </fieldset>
  );
}

export function SaveFoodInformation({
  slug,
  revision,
  ingredients,
  source,
  allergens,
}: {
  slug: string;
  revision: number;
  ingredients: string;
  source: string;
  allergens: AllergenDeclaration[];
}) {
  return (
    <CatalogueForm
      operation="save-food-information"
      label="Save food information"
      formLabel="Food information editor"
      fixed={{ slug, revision: String(revision) }}
      fields={[
        {
          name: 'ingredients',
          label: 'Ingredients',
          value: ingredients,
          kind: 'textarea',
          required: false,
        },
        {
          name: 'source',
          label: 'Source reference',
          value: source,
          description:
            'Record the recipe, supplier specification or cross-contact assessment used for review. This stays in the admin workspace.',
          required: false,
        },
      ]}
    >
      <section className="food-allergens">
        <AllergenGroup
          kind="contains"
          declarations={allergens.filter(({ kind }) => kind === 'contains')}
        />
        <AllergenGroup
          kind="may-contain"
          declarations={allergens.filter(({ kind }) => kind === 'may-contain')}
        />
      </section>
    </CatalogueForm>
  );
}

export function ApproveFoodInformation({
  slug,
  revision,
}: {
  slug: string;
  revision: number;
}) {
  const [confirmed, setConfirmed] = useState(false);
  return (
    <CatalogueForm
      operation="approve-food-information"
      label="Approve food information"
      formLabel="Food information approval"
      fixed={{ slug, revision: String(revision) }}
    >
      <Text as="p" color="secondary">
        Approval applies to the last saved revision. Save any changes before
        approving.
      </Text>
      <CheckboxInput
        label="I checked the ingredients and cross-contact declarations against the source records."
        htmlName="confirmed"
        value={confirmed}
        onChange={setConfirmed}
        isRequired
      />
    </CatalogueForm>
  );
}
