"use client";

import { useState, useTransition, type FormEvent } from "react";
import { CheckCircle2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  submitClientSelfForm,
  type ClientSelfFormState,
} from "@/modules/client/self-form-actions";
import { CLIENT_MARITAL_STATUS_OPTIONS } from "@/modules/client/marital-status";

type CityOption = { id: string; name: string; state: string };

const initialState: ClientSelfFormState = { status: "idle" };

const selectClass =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

function normalize(value: string) {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
}

function maskCpf(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 11);
  return digits
    .replace(/^(\d{3})(\d)/, "$1.$2")
    .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1-$2");
}

function maskCep(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  return digits.length > 5
    ? `${digits.slice(0, 5)}-${digits.slice(5)}`
    : digits;
}

export function ClientSelfForm({
  token,
  defaultName,
  cities,
}: {
  token: string;
  defaultName: string;
  cities: CityOption[];
}) {
  const [cpf, setCpf] = useState("");
  const [zipCode, setZipCode] = useState("");
  const [street, setStreet] = useState("");
  const [cityId, setCityId] = useState("");
  const [cepHint, setCepHint] = useState<string | null>(null);

  const [state, setState] = useState<ClientSelfFormState>(initialState);
  const [isPending, startTransition] = useTransition();

  // onSubmit em vez de form action: com action o React limpa os campos
  // depois do envio, e num erro a pessoa perderia tudo que digitou.
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      try {
        setState(
          await submitClientSelfForm(token, {
            name: formData.get("name"),
            email: formData.get("email"),
            cpf,
            rg: formData.get("rg"),
            birthDate: formData.get("birthDate"),
            profession: formData.get("profession"),
            maritalStatus: formData.get("maritalStatus"),
            zipCode,
            street,
            number: formData.get("number"),
            cityId,
            website: formData.get("website"),
          }),
        );
      } catch {
        setState({ status: "error", message: "Sem conexão. Tente de novo." });
      }
    });
  }

  async function handleCep(rawValue: string) {
    const masked = maskCep(rawValue);
    setZipCode(masked);
    setCepHint(null);
    const digits = masked.replace(/\D/g, "");
    if (digits.length !== 8) return;

    try {
      const response = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
      const data = await response.json();
      if (data.erro) {
        setCepHint("CEP não encontrado. Confira os números.");
        return;
      }
      if (data.logradouro) setStreet(data.logradouro);
      const city = cities.find(
        (option) =>
          normalize(option.name) === normalize(data.localidade ?? "") &&
          option.state === data.uf,
      );
      if (city) setCityId(city.id);
    } catch {
      // Sem internet ou ViaCEP fora: a pessoa preenche a rua à mão.
    }
  }

  if (state.status === "success") {
    return (
      <div className="flex flex-col items-center gap-3 rounded-[20px] border border-border/60 bg-card p-8 text-center">
        <CheckCircle2 className="size-10 text-emerald-600" />
        <h2 className="font-heading text-xl font-semibold">Dados enviados!</h2>
        <p className="text-sm text-muted-foreground">
          Obrigado. Seu corretor já recebeu as informações e vai continuar seu
          atendimento.
        </p>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-5 rounded-[20px] border border-border/60 bg-card p-5 sm:p-6"
    >
      <div className="space-y-1.5">
        <Label htmlFor="name">Nome completo</Label>
        <Input
          id="name"
          name="name"
          defaultValue={defaultName}
          required
          autoComplete="name"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="email">E-mail</Label>
        <Input id="email" name="email" type="email" autoComplete="email" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="cpf">CPF</Label>
          <Input
            id="cpf"
            inputMode="numeric"
            value={cpf}
            onChange={(event) => setCpf(maskCpf(event.target.value))}
            placeholder="000.000.000-00"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="rg">RG</Label>
          <Input id="rg" name="rg" maxLength={20} />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="birthDate">Data de nascimento</Label>
          <Input
            id="birthDate"
            name="birthDate"
            type="date"
            autoComplete="bday"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="profession">Profissão</Label>
          <Input id="profession" name="profession" maxLength={80} />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="maritalStatus">Estado civil</Label>
        <select
          id="maritalStatus"
          name="maritalStatus"
          defaultValue=""
          className={selectClass}
        >
          <option value="">Selecione</option>
          {CLIENT_MARITAL_STATUS_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-3">
        <Label>Endereço</Label>
        <div className="grid grid-cols-2 gap-3">
          <Input
            inputMode="numeric"
            placeholder="CEP"
            value={zipCode}
            onChange={(event) => handleCep(event.target.value)}
            autoComplete="postal-code"
          />
          <Input name="number" placeholder="Número" maxLength={20} />
        </div>
        {cepHint ? <p className="text-xs text-destructive">{cepHint}</p> : null}
        <Input
          placeholder="Rua"
          value={street}
          onChange={(event) => setStreet(event.target.value)}
          maxLength={150}
          autoComplete="address-line1"
        />
        <select
          aria-label="Cidade"
          value={cityId}
          onChange={(event) => setCityId(event.target.value)}
          className={selectClass}
        >
          <option value="">Cidade</option>
          {cities.map((city) => (
            <option key={city.id} value={city.id}>
              {city.name} - {city.state}
            </option>
          ))}
        </select>
      </div>

      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="absolute -left-[9999px] h-0 w-0 opacity-0"
      />

      {state.status === "error" && state.message ? (
        <p className="text-sm text-destructive">{state.message}</p>
      ) : null}

      <Button type="submit" disabled={isPending} className="w-full">
        {isPending ? "Enviando..." : "Enviar meus dados"}
      </Button>
    </form>
  );
}
